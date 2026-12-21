# Crée une machine VirtualBox qui se comporte comme l'iMac mid-2007 (iMac7,1)
# pour tester Chablais OS avant de l'installer pour de vrai.
#
#   .\build\vm\create-vm.ps1                 # crée la VM avec la dernière ISO de build\out et la démarre
#   .\build\vm\create-vm.ps1 -Force          # supprime et recrée la VM
#   .\build\vm\create-vm.ps1 -CpuCap 30      # ajuste le bridage CPU (voir plus bas)
#   .\build\vm\create-vm.ps1 -Nat            # réseau NAT au lieu du pont (télécommande : http://localhost:18080/remote)
#
# Correspondance avec l'iMac réel
#   Processeur  Core 2 Duo T7300 2 GHz, 2 cœurs  -> 2 vCPU bridés (cpu-execution-cap)
#   Mémoire     4 Go DDR2                         -> 4096 Mo
#   Firmware    EFI 32 bits (CPU 64 bits)         -> --firmware efi32 : même chemin de démarrage (BOOTIA32.EFI)
#   Graphique   Radeon HD 2600 Pro 256 Mo         -> VMSVGA 128 Mo + 3D (non bridable, voir README)
#   Écran       20" 1680x1050 (ou 24" 1920x1200)  -> indication de mode 1680x1050
#   Disque      SATA 7200 tr/min (~60 Mo/s)       -> AHCI + groupe de bande passante 60 Mo/s
#   Son         Intel HDA (ALC885)                -> HDA
#   Réseau      Wi-Fi 802.11n                     -> pont sur la carte réseau active du PC
param(
  [string]$Iso,
  [string]$Name = 'Chablais OS (iMac 2007)',
  [int]$CpuCap = 25,
  [int]$DiskGB = 40,
  [int]$Width = 1680, [int]$Height = 1050,
  [switch]$Force, [switch]$Nat, [switch]$NoStart
)
# PowerShell 5.1 : la sortie d'erreur des outils natifs n'est pas une erreur, les échecs sont testés via $LASTEXITCODE
$ErrorActionPreference = 'Continue'
$vbox = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
if (-not (Test-Path $vbox)) { throw "VirtualBox n'est pas installé (https://www.virtualbox.org/)" }
function VBox {
  # VBoxManage écrit sa progression sur stderr : on la laisse passer (PowerShell 5.1)
  $ErrorActionPreference = 'Continue'
  & $vbox @args 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -notmatch '^0%\.\.\.' } | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "VBoxManage $($args -join ' ') a échoué" }
}

$root = (Resolve-Path "$PSScriptRoot\..\..").Path
if (-not $Iso) {
  $Iso = Get-ChildItem "$root\build\out\chablais-os-*.iso" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName
  if (-not $Iso) { throw "Aucune ISO dans build\out : lancez d'abord .\build\build.ps1" }
}
Write-Host "ISO : $Iso"

# --- VM existante ?
$exists = (& $vbox list vms) -match [regex]::Escape("`"$Name`"")
if ($exists) {
  if (-not $Force) { Write-Host "La VM existe déjà (utilisez -Force pour la recréer). Démarrage…"; if (-not $NoStart) { VBox startvm $Name --type gui }; return }
  & $vbox controlvm $Name poweroff 2>$null | Out-Null; Start-Sleep 2
  VBox unregistervm $Name --delete
}

# --- machine
VBox createvm --name $Name --ostype Debian_64 --register
$cfgDir = Split-Path ((& $vbox showvminfo $Name --machinereadable | Select-String '^CfgFile=').ToString().Split('=',2)[1].Trim('"'))

# Processeur : un cœur P de l'i5-12450HX est ~4 à 4,5x plus rapide qu'un cœur de
# Core 2 Duo T7300 (Merom, 2 GHz, sans AVX). 25 % d'exécution sur 2 vCPU donne
# un ordre de grandeur réaliste pour le JavaScript, le décodage vidéo logiciel et yt-dlp.
VBox modifyvm $Name `
  --firmware efi32 `
  --cpus 2 --cpu-execution-cap $CpuCap `
  --memory 4096 `
  --ioapic on --pae on --nested-paging on --large-pages off `
  --paravirt-provider default `
  --graphicscontroller vmsvga --vram 128 --accelerate-3d on `
  --audio-driver default --audio-controller hda --audio-enabled on --audio-out on `
  --mouse usbtablet --keyboard ps2 `
  --rtc-use-utc on `
  --boot1 dvd --boot2 disk --boot3 none --boot4 none

# Réseau : pont sur la carte active (la télécommande du téléphone joint la VM comme l'iMac)
if ($Nat) {
  VBox modifyvm $Name --nic1 nat --nat-pf1 "chablais,tcp,,18080,,8080"
} else {
  $route = Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object RouteMetric | Select-Object -First 1
  $desc = (Get-NetAdapter -InterfaceIndex $route.InterfaceIndex).InterfaceDescription
  $bridged = (& $vbox list bridgedifs | Select-String '^Name:\s+(.*)$' | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() }) |
    Where-Object { $_ -eq $desc } | Select-Object -First 1
  if ($bridged) { VBox modifyvm $Name --nic1 bridged --bridge-adapter1 $bridged --nic-type1 82540EM; Write-Host "Réseau : pont sur « $bridged »" }
  else { Write-Warning "Carte « $desc » introuvable pour le pont : NAT utilisé (télécommande sur http://localhost:18080/remote)"; VBox modifyvm $Name --nic1 nat --nat-pf1 "chablais,tcp,,18080,,8080" }
}

# Stockage : disque dur bridé comme un SATA 7200 tr/min de 2007
$disk = Join-Path $cfgDir 'chablais.vdi'
if (Test-Path $disk) { & $vbox closemedium disk $disk --delete 2>$null | Out-Null; Remove-Item $disk -Force -ErrorAction SilentlyContinue }
VBox createmedium disk --filename $disk --size ($DiskGB * 1024) --format VDI
VBox storagectl $Name --name SATA --add sata --controller IntelAhci --portcount 2 --hostiocache on
VBox bandwidthctl $Name add HDD2007 --type disk --limit 60M
VBox storageattach $Name --storagectl SATA --port 0 --device 0 --type hdd --medium $disk --bandwidthgroup HDD2007 --nonrotational off
VBox storageattach $Name --storagectl SATA --port 1 --device 0 --type dvddrive --medium $Iso

# Écran : 1680x1050 comme l'iMac 20"
VBox setextradata $Name 'CustomVideoMode1' "${Width}x${Height}x32"
VBox setextradata $Name 'GUI/LastGuestSizeHint' "$Width,$Height"
VBox setextradata $Name 'GUI/ScaleFactor' '1'

Write-Host ""
Write-Host "VM « $Name » créée : 2 vCPU à $CpuCap %, 4 Go, EFI 32 bits, VMSVGA 128 Mo, disque $DiskGB Go bridé à 60 Mo/s." -ForegroundColor Green
if (-not $NoStart) {
  VBox startvm $Name --type gui
  # indication de résolution une fois le noyau démarré
  Start-Sleep 25
  & $vbox controlvm $Name setvideomodehint $Width $Height 32 2>$null | Out-Null
  Write-Host "Démarrée. Sur la VM : session live -> Chablais. Pour installer sur le disque virtuel : sudo chablais-install /dev/sda"
}
