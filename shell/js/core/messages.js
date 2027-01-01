// Catalogue des messages reçus en français et traduits à l'affichage avec tr() : ceux des scripts
// chablais-install et chablais-update, et ceux du serveur qui ont une partie variable.
// Ce fichier n'est pas chargé : il sert à build/verifier-langues.py et aux traducteurs.
import { N_ } from './i18n.js';

export const INSTALL = [
  N_('Libération du disque'), N_('Effacement des anciennes partitions'), N_('Création des partitions EFI et système'),
  N_('Partition EFI (FAT32)'), N_('Partition système (ext4)'), N_('Lecture de la clé USB'),
  N_('{fait} Go sur {total} Go · {debit} Mo/s'), N_('{fait} Go sur {total} Go'), N_('Nom de l\'appareil, langue, réseau Wi-Fi et préférences'),
  N_('Langue du système et nouvelle identité de la machine'), N_('Retrait des composants de la clé USB, création de l\'image de démarrage'),
  N_('GRUB pour EFI 32 bits (iMac), EFI 64 bits et BIOS'), N_('Contrôle du noyau, du menu de démarrage et des chargeurs EFI'),
  N_('Recherche de l\'installation existante'), N_('Vérification du système de fichiers'),
  N_('Copie de sécurité des réglages, du Wi-Fi et des préférences'), N_('Inventaire des fichiers du système'),
  N_('Remplacement des fichiers du système (vos données restent en place)'), N_('{n} fichiers mis à jour'),
  N_('Mise à jour des réglages de démarrage'),
  // erreurs
  N_('outil manquant : {outil}'), N_('partition {partition} introuvable'), N_('à lancer avec sudo'),
  N_('session live introuvable : lancez l\'installation depuis la clé USB Chablais OS'), N_('aucun disque indiqué'),
  N_('disque invalide : {disque}'), N_('{disque} n\'est pas un disque entier'), N_('{disque} est la clé d\'installation'),
  N_('disque trop petit ({taille} Go, 8 Go minimum)'), N_('aucun Chablais OS trouvé sur {disque} (mise à jour impossible)'),
  N_('une installation est déjà en cours'), N_('la copie du système a échoué'), N_('la copie du système a échoué (rsync {code})'),
  N_('copie incomplète (init absent)'), N_('noyau absent'), N_('initramfs absent'), N_('menu GRUB incomplet'),
  N_('chargeur EFI 32 bits absent'), N_('chargeur EFI 64 bits absent'), N_('initramfs encore en mode live'), N_('fstab incohérent'),
  N_('utilisateur chablais absent'), N_('système de fichiers endommagé : réinstallation nécessaire'),
  N_('installation existante incomplète : réinstallation nécessaire'), N_('pas assez de place libre sur le disque pour la mise à jour'),
];

export const UPDATE = [
  N_('Numéro de version publié illisible'), N_('Pas de connexion à Internet'), N_('La mise à jour des paquets Debian a échoué'),
  N_('La version téléchargée est incomplète'), N_('Le téléchargement de Chablais OS a échoué'), N_('Installation des composants'),
  N_('La nouvelle version ne démarre pas'), N_('La nouvelle version n\'a pas pu être installée : l\'ancienne a été remise en place'),
  N_('Téléchargement : {fait} Mo sur {total} Mo'), N_('Le téléchargement s\'est arrêté. Réessayez : il reprendra où il en était'),
  N_('Vérification du téléchargement'), N_('L\'image téléchargée est abîmée : réessayez'), N_('L\'image de cette version n\'est pas en ligne'),
  N_('Menu de démarrage trop ancien : utilisez la clé USB'), N_('Dossier de téléchargement inattendu'),
  N_('Pas assez de place : il manque {taille} Go sur le disque'), N_('Téléchargement'), N_('Préparation du redémarrage'), N_('Prêt à installer'),
  N_('Le redémarrage a échoué : redémarrez l\'ordinateur'), N_('Impossible depuis la clé USB : installez d\'abord Chablais OS'),
  N_('La mise à jour a échoué'), N_('Aucune version de Chablais OS accessible en ligne'), N_('GitHub ne répond pas (erreur {code})'),
];

export const SERVER = [
  N_('Échec à l\'étape « {etape} »'), N_('L\'installation s\'est interrompue ({etape})'), N_('Connecté à {ssid}'),
  N_('Connecté à {ssid} (simulation)'), N_('Résolution {mode} (simulation)'), N_('Action « {action} » simulée'),
  N_('{carte} (pilote {pilote})'),
];
