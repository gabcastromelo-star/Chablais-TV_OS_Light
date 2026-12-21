# Construit l'ISO Chablais OS depuis Windows avec Docker Desktop (backend WSL 2).
#   .\build\build.ps1              # ISO standard (Chrome téléchargé au 1er démarrage)
#   .\build\build.ps1 -Chrome      # intègre Google Chrome (usage personnel)
param([switch]$Chrome)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..").Path
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw "Docker Desktop est requis (https://docs.docker.com/desktop/)" }

# docker écrit sa progression sur stderr : ne pas la traiter comme une erreur (PowerShell 5.1)
$ErrorActionPreference = 'Continue'
docker pull -q debian:bookworm 2>&1 | Out-Host

# image de construction avec les outils déjà installés (créée une fois, ~2 min gagnées ensuite)
$tools = 'live-build debootstrap squashfs-tools xorriso mtools dosfstools grub-efi-amd64-bin grub-efi-ia32-bin grub-pc-bin syslinux syslinux-common isolinux librsvg2-bin grub-common fonts-dejavu-core rsync ca-certificates curl build-essential cmake pkg-config libssl-dev libplist-dev libavahi-compat-libdnssd-dev libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev libx11-dev'
docker image inspect chablais-builder *> $null
if ($LASTEXITCODE -ne 0) {
  "FROM debian:bookworm`nRUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends $tools && rm -rf /var/lib/apt/lists/*" |
    docker build -q -t chablais-builder - 2>&1 | Out-Host
}

# volume nommé pour le cache apt/live-build : les rebuilds suivants sont bien plus rapides
docker volume create chablais-build-cache | Out-Null
$envs = @('-e', "CHROME=$([int][bool]$Chrome)")
docker run --rm --privileged `
  -v "${root}:/src" `
  -v chablais-build-cache:/tmp/chablais-build/cache `
  @envs chablais-builder `
  bash -c "sed -i 's/\r$//' /src/build/build.sh && bash /src/build/build.sh"
if ($LASTEXITCODE -ne 0) { throw "La construction a échoué (voir build\out\build.log)" }
Write-Host "ISO : $root\build\out" -ForegroundColor Green
