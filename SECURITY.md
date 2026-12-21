# Politique de sécurité

## Versions suivies

| Version | Corrections de sécurité |
|---|---|
| 1.0.x | ✔ |


## Modèle de menace

Chablais OS est conçu pour un **réseau domestique**. Il protège contre :

- un appareil du même Wi-Fi qui voudrait piloter la TV (code à 4 chiffres, jetons par appareil) ;
- un iPhone inconnu qui voudrait recopier son écran (code AirPlay) ;
- une page web ouverte sur la TV qui voudrait appeler le serveur local (contrôle de l'en-tête Origin) ;
- le DNS rebinding (noms d'hôte limités à `localhost`, une adresse IP ou un nom `.local`) ;
- la lecture de fichiers arbitraires (dossiers autorisés seulement).

Hors périmètre : un attaquant ayant un accès physique à l'iMac, ou un réseau local entièrement hostile
(le trafic de la télécommande est en HTTP, non chiffré).

## Recommandations

- Changez le mot de passe du compte `chablais` (par défaut `chablais`) avant d'activer SSH : `passwd`.
- Gardez le code d'accès activé, et utilisez « Nouveau code » si un appareil ne doit plus piloter la TV.
- Mettez Debian à jour régulièrement : `sudo apt update && sudo apt upgrade`.

Les détails techniques sont dans [docs/DESIGN.md](docs/DESIGN.md#sécurité).
