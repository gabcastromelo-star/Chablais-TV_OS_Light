# Guide d'utilisation de Chablais OS

Ce guide décrit l'usage quotidien de la TV, pour la version 1.0.0. Il existe aussi [en PDF](GUIDE.pdf), à imprimer ou à
garder sur le téléphone. Pour l'installation, voir [INSTALL.md](INSTALL.md) ; pour l'architecture, [DESIGN.md](DESIGN.md).

## 1. Piloter la TV

Plusieurs façons de piloter, utilisables en même temps :

| | Naviguer | OK | Retour | Accueil | Lecture / pause |
|---|---|---|---|---|---|
| **Clavier** | flèches | Entrée | Échap | Origine ou F1 | Espace |
| **Souris** | pointer, molette | clic | — | logo en haut à gauche | boutons du lecteur |
| **Apple Remote** (dans les menus) | + / − = ↑ ↓, ◀◀ ▶▶ = ← → | ▶‖ | Menu | — | ▶‖ (pendant une lecture) |
| **Téléphone** | croix ou pavé tactile | OK | ⟲ | ⌂ | ▶‖ |

- Le **pavé tactile** d'un ordinateur portable marche comme une souris. La molette fait défiler une rangée horizontale
  de gauche à droite quand le pointeur est dessus.
- La touche **Suppr** (⌫) sert seulement à effacer du texte : elle ne revient pas en arrière.
- Les **touches de volume** du clavier (y compris celles du clavier Apple) règlent le son de la TV.
- La navigation Apple Remote se désactive dans **Paramètres › Personnalisation › Navigation Apple Remote**.

## 2. Accueil

![Écran d'accueil : heure, météo, reprise YouTube, applications et widgets](images/accueil3.png)

- Salutation, heure, date et météo de votre ville.
- **Reprendre sur YouTube** : la dernière vidéo, là où vous l'aviez laissée.
- **Applications** : **Paramètres › Accueil** permet de les afficher, de les masquer et de les ranger avec les boutons
  Monter et Descendre. **Ordre d'origine** remet tout comme au début.
- **En direct** : les widgets RTS, RTP, Sport (résultats de football) et 20 minutes. Dans **Paramètres › Accueil**,
  chacun peut être affiché ou masqué, placé en haut ou tout en bas, et déplacé.
- La barre du haut : retour à l'accueil (logo), lecture en cours, téléphones connectés, météo, réseau, horloge, **Éteindre** (ouvre le menu Alimentation, voir la section 8).

## 3. Applications

### YouTube

Cinq onglets : **Accueil**, **Shorts**, **Rechercher**, **Abonnements** et **Historique**. Aucun compte Google n'est nécessaire :
les abonnements et l'historique restent sur la TV.

![Page d'une chaîne YouTube, onglet Shorts](images/youtube_shorts.png)

**Chaînes** : une page par chaîne, avec ses onglets (Vidéos, Shorts, En direct, Sorties, Podcasts, Playlists : seulement ceux
qu'elle possède). Une playlist s'ouvre sur ses vidéos ; **Tout lire** les enchaîne.

**Shorts** : un onglet par thème, et un onglet sur la page de chaque chaîne. **▲ ▼** passent d'un Short à l'autre,
le suivant démarre tout seul. Ils n'apparaissent pas dans l'historique.

Toutes les vidéos passent par le lecteur intégré de l'interface (pas de lecteur externe) : démarrage
immédiat, à la qualité choisie ci-dessous, avec l'image et le son téléchargés séparément puis
synchronisés (le flux simple 360p sert de secours).

**Qualité YouTube maximale** (Paramètres › Affichage et lecture) : 360p, 480p, **720p** (recommandé sur l'iMac 2007),
1080p (peut saccader, souvent en 60 images/s) ou 1440p. La définition choisie est respectée ; à définition
égale, la version à 30 images/s est préférée. Le 1440p n'existe chez YouTube qu'en VP9 : trop lourd pour un
Core 2 Duo (et l'écran de l'iMac fait 1920×1200), il est prévu pour un ordinateur plus récent.

![Lecteur vidéo : avance, pause, sous-titres et vitesse](images/lecteur.png)

Pendant la lecture : pause, avance et recul, **langue du son** (vidéos YouTube doublées), **sous-titres** au
choix, **vitesse** de lecture. Retour ou Échap ferme le lecteur. L'aspect des sous-titres et leur langue se règlent
dans Paramètres › Affichage et lecture. YouTube refuse souvent ses traductions automatiques : le lecteur le signale.

### Play RTS et RTP Play
Interfaces natives : directs, à la une, émissions, thèmes, recherche, reprise. Les contenus protégés
(films, directs RTS 1 et RTS 2) s'ouvrent dans le site Play RTS, plein écran, via Google Chrome.
RTP signale les chaînes géo-bloquées ou chiffrées. Les sous-titres portugais sont proposés pour les épisodes qui en ont.

### 20 Minutes
Actualités romandes par rubrique (à la une, Suisse, monde, sports…). Un article s'ouvre en mode lecture ; « Web complet »
ouvre la vraie page. Le widget de l'accueil ouvre les mêmes articles.

### Netflix, Disney+, Sunrise TV, Spotify
Sites officiels plein écran dans **Google Chrome**, qui fournit le module de lecture protégée (Widevine).
Connectez-vous une fois (clavier du téléphone pratique) : la session est mémorisée.

- **Ouvrir** : la fenêtre apparaît en ≈ 0,1 s, car Chrome reste prêt en arrière-plan (≈ 150 Mo de mémoire ;
  désactivable dans **Paramètres › Affichage et lecture › Ouverture rapide**).
- **Revenir à Chablais** : touche **Accueil** du téléphone, ou amener la souris dans le coin tout en haut
  à gauche, puis « Quitter ».
- Ouvrir une de ces applications coupe la radio.
- Le gestionnaire de mots de passe de Chrome est désactivé : Chrome ne propose pas d'enregistrer vos mots de passe.

![Quitter une application : la souris en haut à gauche](images/quitter_une_app_chrome.png)

### Médias
Une app, quatre onglets :

- **Musique** : titres, albums, artistes, lecture en cours.
- **Vidéos** : récentes et dossiers.
- **Photos** : toutes les photos ou par album, diaporama. Les photos envoyées depuis un téléphone sont dans
  l'album **Téléphone**.
- **Fichiers** : dossiers personnels et clés USB (montées automatiquement).

![Médias, onglet Musique](images/media.png)

Changer d'onglet referme la sous-page ouverte (album, dossier). Copiez vos fichiers dans
`/home/chablais/Musique`, `Vidéos` et `Images`, ou branchez une clé USB.

### Radio
Onglets **Populaires**, **Favoris**, **Genres**, **Rechercher** (Radio Browser) et **Podcasts** :
abonnements, classement et recherche (annuaire Apple Podcasts), épisodes lus depuis le flux RSS.
Le pays des radios se règle dans **Paramètres › Affichage et lecture**.

### TV
Chaînes IPTV d'une liste M3U (par défaut celle d'iptv-org pour la France), modifiable dans
**Paramètres › Affichage et lecture › Playlist TV**.

### Téléphone
Deux onglets : **Projection** et **Télécommande** (voir les sections 4 et 5).

### Jeux
Tous se jouent à la télécommande. Les sons se coupent avec le bouton sous la liste des jeux. Sauf pour Memory, la
télécommande du téléphone affiche la croix même si elle est en mode pavé tactile.

![Solitaire](images/solitaire.png)

| Jeu | Commandes |
|---|---|
| **Serpent** | flèches pour diriger, ▶‖ pause, OK pour rejouer |
| **Blocs** | ← → déplacer, ↑ tourner, ↓ descendre, OK faire tomber, ▶‖ pause. Une ligne complète s'efface, le jeu accélère toutes les 10 lignes |
| **Memory** | flèches et OK pour retourner les cartes |
| **Solitaire** (Klondike) | souris : glisser-déposer, double-clic vers les fondations. Télécommande : flèches, OK prendre puis poser, Retour reposer la carte, ▶‖ vers les fondations, ⏮ annuler |
| **Bouquetin** | OK ou ↑ sauter, ↓ se baisser, ▶‖ pause. De plus en plus vite |
| **Étincelle** | OK ou ↑ sauter en rythme, ▶‖ pause, ← → changer de parcours (trois parcours) |

### Météo, Horloge, Navigateur, Infos système
- **Météo** : prévisions Open-Meteo, lever et coucher du soleil. La ville se change dans l'app ou dans
  **Paramètres › Région et clavier**.
- **Horloge** : horloges du monde, minuteur, chronomètre avec tours et réveil. La TV doit rester allumée pour que le
  réveil sonne : ni éteinte, ni en veille.
- **Navigateur** : résultats, articles et pages d'accueil des sites sont affichés par Chablais OS lui-même, en cartes et
  gros texte ; les liens se suivent à la télécommande. « Page d'origine » ouvre le vrai site en plein écran.
  La recherche passe par **SearXNG**, installé dans Chablais OS : il interroge DuckDuckGo, Yahoo et Google, puis
  s'arrête après un quart d'heure sans recherche. En secours facultatif, une clé gratuite de
  [tavily.com](https://app.tavily.com) se saisit dans **Paramètres › Affichage et lecture › Recherche web du Navigateur**.
- **Infos système** : processeur, mémoire, carte graphique, réseau, versions.

## 4. Projection depuis un téléphone

![Téléphone › Projection : recopie AirPlay et envoi de photos](images/telephone.png)

### Recopier l'écran d'un iPhone, iPad ou Mac (AirPlay)
1. Même Wi-Fi que la TV.
2. Centre de contrôle › **Recopie de l'écran** › choisir le nom de la TV (« Chablais TV » par défaut).
3. Saisir le **code qui s'affiche sur la TV** : il est propre à cet appareil et demandé une seule fois.

La recopie s'ouvre dans l'app **Téléphone › Projection**, dans un cadre 16:9 :

- **Plein écran** agrandit la recopie ; **Retour** la remet dans le cadre.
- Dans le cadre, **Retour** ou **Arrêter la recopie** la coupe ; le bouton du téléphone aussi.
- Ouvrir une autre app pendant la recopie la passe en plein écran.

La recopie se désactive dans l'onglet Projection (« Désactiver la recopie ») ou dans **Paramètres › Réseau**.

### Envoyer des photos, des vidéos ou un lien (iPhone et Android)
Scannez le QR code de l'onglet **Projection** : il ouvre la télécommande directement sur « Projeter sur la TV »
et contient le code. Choisissez des photos, une vidéo, ou collez un lien (YouTube, article…) : tout s'affiche
aussitôt. Les fichiers restent dans **Médias › Photos › Téléphone**.

## 5. Télécommande du téléphone

![La télécommande sur le téléphone](images/telecommande.png)

1. Même Wi-Fi que la TV.
2. Scannez le QR code de **Téléphone › Télécommande** (ou ouvrez `http://<nom-de-la-tv>.local:8080/remote`).
3. Le code est inclus dans le QR code ; sinon, saisissez le code affiché sur la TV.
4. Ajoutez la page à l'écran d'accueil du téléphone : elle s'ouvre comme une app.

Contenu (sections réordonnables, personnalisables depuis le téléphone avec le bouton en haut à droite) :

- **Navigation** : **croix** (maintenir une flèche répète) ou **pavé tactile** (glisser = souris, toucher = clic,
  deux doigts = défilement, deux doigts touchés = clic droit). Retour, Accueil, Rechercher.
- **Lecture** : précédent, lecture/pause, suivant. **Volume** : −, muet, +.
- **Applications** : raccourcis vers vos apps. **Clavier** : le texte tapé sur le téléphone arrive dans le champ
  sélectionné de la TV.
- **Projeter sur la TV** : envoyer des photos, une vidéo ou un lien (voir la section 4).
- **Alimentation** : relancer l'interface, mettre en veille, redémarrer ou éteindre.
- Couleurs, thème clair ou sombre, vibrations, pavé numérique en option.

### Code d'accès
- Chaque téléphone saisit le code **une seule fois** ; il reçoit ensuite un jeton durable.
- L'interface de la TV ne s'ouvre que sur la TV : un autre appareil qui tape son adresse arrive sur la télécommande.
- **Recopie AirPlay**, comme sur une Apple TV : quand un nouvel iPhone, iPad ou Mac se connecte, la TV
  affiche en grand un **code à 4 chiffres tiré au hasard pour cet appareil**. Une fois saisi, l'appareil est
  mémorisé et n'a plus de code à taper. La liste des appareils autorisés n'est jamais affichée ;
  **Oublier les appareils** (onglet Projection) l'efface, et chacun recevra un nouveau code.
- **Nouveau code** (onglet Projection ou Télécommande) : nouveau code, tous les téléphones et iPhone devront
  le saisir à nouveau.
- **Ne plus demander de code** : tout appareil du Wi-Fi peut piloter la TV (déconseillé hors de chez soi).

## 6. Clavier à l'écran

Disposition **suisse romande** par défaut (QWERTZ, é è à ç ü ö ä, majuscules et symboles) ; AZERTY et QWERTY se choisissent
dans **Paramètres › Région et clavier**. On peut aussi taper au vrai
clavier pendant qu'il est ouvert, accents compris (circonflexe, tréma, aigu, grave), et au clavier du téléphone.

## 7. Paramètres

![Paramètres › Réseau](images/parametres.png)

| Section | Réglages |
|---|---|
| **Réseau** | état de la connexion et adresse IP, recopie AirPlay (activer / désactiver), réseaux Wi-Fi et connexion avec mot de passe |
| **Son** | volume (plus fort, moins fort, muet) ; **sortie** (haut-parleurs, casque, HDMI, USB… selon l'ordinateur) ; **équilibre** gauche-droite et bouton *Centrer* ; **haut-parleurs** à activer ou désactiver un par un, avec un son d'essai de chaque côté. Les réglages sont retenus pour chaque sortie. Des haut-parleurs branchés sur le même canal (grave et aigu du côté gauche, par exemple) apparaissent comme un seul |
| **Affichage et lecture** | **écran** : résolution, effets visuels (Automatiques, Équilibrés, Économie), économiseur d'écran, **extinction automatique**, bouton « Mise en veille » affiché ou masqué ; **lecture vidéo** : qualité YouTube maximale, ouverture rapide de Netflix/Disney+ ; **sous-titres** : affichage automatique, taille, couleur, fond ; **TV, radio et recherche** : playlist TV, pays des radios, recherche web |
| **Personnalisation** | fond d'écran (Aurore, Prairie, Agrume, Lac, Brume), horloge 24 h, navigation Apple Remote |
| **Région et clavier** | **région et heure** : ville de la météo, horloges du monde, nom de l'appareil ; **clavier** : disposition du clavier physique (suisse, français, allemand, portugais, espagnol, italien, anglais ; Mac ou PC pour le suisse romand et le français), répétition des touches, disposition du clavier à l'écran (QWERTZ, AZERTY, QWERTY), essai |
| **Accueil** | applications (affichées, ordre), widgets (affichés, position, ordre) |
| **Système** | installer sur le disque (depuis la clé), infos système, **mettre à jour le système**, mettre à jour le moteur YouTube, tester la mise en veille (puces Radeon concernées), réinitialiser la télécommande, **réinitialiser la TV** (efface réglages, historique, scores, téléphones reliés et comptes connectés ; vos fichiers et le Wi-Fi restent), alimentation |

**Effets « Automatiques »** : « Économie » sur une machine à 2 cœurs ou moins (cas de l'iMac), ombres courtes
au lieu des grandes ombres floues, un seul contour orange autour de l'élément sélectionné.

## 8. Éteindre et rallumer

Le menu **Alimentation** propose : éteindre l'écran, mise en veille, relancer l'interface, redémarrer, éteindre.

- Le **bouton d'alimentation** de l'ordinateur affiche le **menu d'extinction** à l'écran, comme **Éteindre** (en haut à
  droite, accueil ou téléphone). Un appui de 5 secondes éteint directement.
- **Éteindre** ferme les applications et éteint complètement l'ordinateur. Rien n'est gardé en mémoire.
- **Mise en veille** : l'ordinateur reste allumé au ralenti, ventilateurs arrêtés, et revient en quelques secondes avec
  le bouton d'alimentation ou le clavier. Le bouton se masque dans **Paramètres › Affichage et lecture**.
- **Image rouge au réveil** (iMac 2007 à 2011, puce Radeon) : **Paramètres › Système › Tester la mise en veille**. La TV
  s'endort et se réveille avec une correction différente à chaque essai, demande si les couleurs sont bonnes et garde
  la première qui marche en 3 secondes au plus. Elle redémarre entre deux essais.
- On le rallume avec le **bouton d'alimentation** : la TV démarre normalement et arrive sur l'**accueil**. La connexion
  Internet peut revenir quelques secondes après.
- **Extinction automatique** (Paramètres › Affichage et lecture) : après 30 min à 4 h sans activité, sauf pendant une lecture.
- **Infos système** affiche la durée du dernier démarrage, comptée depuis le menu de démarrage.

## 9. Mettre à jour

- **Moteur YouTube** (yt-dlp) : automatique chaque jour ; manuel dans Paramètres › Système.
- **Système** : **Paramètres › Système › Mettre à jour le système**. Met à jour les logiciels Debian, puis
  Chablais OS si une version plus récente est publiée sur GitHub (dépôt public nécessaire). Réglages et fichiers
  sont conservés ; si la nouvelle version ne démarre pas, l'ancienne est remise en place. Quand
  une version change aussi le noyau ou le démarrage, la TV propose la **mise à jour complète** : elle télécharge
  l'image (environ 800 Mo, 2,5 Go libres nécessaires), redémarre et s'installe toute seule, sans clé USB. Après une
  coupure de courant, elle reprend au rallumage. Une version bêta reçoit aussi les bêtas suivantes.
- **Avec une clé USB** : démarrez sur une clé USB de la nouvelle version, choisissez « Installer Chablais OS »,
  puis le disque où Chablais est installé : l'assistant propose **Mettre à jour**, qui conserve réglages,
  Wi-Fi, fichiers et préférences.
- **Paquets Debian** : `sudo apt update && sudo apt upgrade` (accès console ou SSH).

## 10. En cas de problème

| Problème | Que faire |
|---|---|
| **Une vidéo YouTube ne démarre plus** | **Paramètres › Système › Mettre à jour le moteur YouTube**, puis relancer la vidéo |
| **La vidéo saccade** | baisser la **qualité YouTube maximale** (720p ou 480p) et choisir les effets **Économie** |
| **Aucun réseau Wi-Fi** | lire le message de **Paramètres › Réseau** : il dit si la carte n'est pas reconnue, pas encore installée ou coupée. Un câble Ethernet dépanne dans tous les cas |
| **Pas de son** | vérifier que le son n'est pas coupé, puis choisir la bonne prise dans **Paramètres › Son › Sortie** |
| **Le téléphone ne trouve pas la TV** | mettre les deux sur le même réseau, puis scanner de nouveau le QR code de **Téléphone** |
| **Le code est refusé** | **Téléphone › Projection › Nouveau code**, puis le saisir sur chaque appareil |
| **Image rouge au réveil** | **Paramètres › Système › Tester la mise en veille** ; en attendant, masquer le bouton de mise en veille |
| **L'interface ne répond plus** | **Alimentation › Relancer l'interface** depuis le téléphone ; sinon, 5 secondes sur le bouton d'alimentation pour éteindre |
