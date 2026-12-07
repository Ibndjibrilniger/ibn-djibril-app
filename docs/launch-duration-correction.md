# Correction de la durée de présentation

> Document historique : la demande ultérieure de démarrage immédiat a remplacé
> la présentation minimale. Le comportement actuel est décrit dans
> `mobile-startup-validation.md`. Aucun délai artificiel n'est conservé.

## Cause vérifiée

La correction précédente rendait la barre animée visible, mais retirait
l'écran dès que les cartes du catalogue étaient disponibles. Cela ne répondait
pas à la demande explicite d'une présentation de 3 à 5 secondes. Le style
installé réduisait aussi le logo et la présentation par rapport au navigateur.
Un déploiement réussi ne pouvait pas corriger ces choix de comportement.

## Correction

- Introduction de quatre secondes minimum en navigateur et en PWA installée.
- Catalogue chargé en parallèle, sans retarder les requêtes ou les prix.
- Mesure de disponibilité du catalogue distincte du temps de présentation.
- Logo existant conservé, affiché plus lisiblement ; entrées animées légères.
- Préférence de mouvement réduit respectée ; erreurs et reprise préservées.
- Versions CSS, JS et Service Worker mises à jour ensemble.

L'écran natif d'Android reste sous le contrôle du système. Cette correction
porte sur l'introduction web après son ouverture, et non sur sa durée native.

## Logo

Une proposition agrandie et légèrement accentuée, issue de l'image fournie,
est présentée séparément. Elle ne remplace aucun fichier public. Un
agrandissement raster ne restitue pas les détails absents de la photo ; un
original vectoriel ou une image source de meilleure qualité reste nécessaire
pour une reproduction réellement nette à grande échelle.

## Statistiques et publication

Le pays est estimé depuis l'adresse publique reçue via le proxy de confiance,
sans enregistrer l'adresse ni utiliser la langue comme pays. Les informations
de navigateur et de système restent limitées à celles effectivement déclarées.
Les champs inconnus ne doivent pas être inventés.

La vérification privée déjà confirmée par le propriétaire ne dispense pas des
tests de stockage et d'affichage. Les tests utilisent leur base isolée et
annulent leurs écritures ; aucune donnée de production n'est modifiée.

Pour la publication, vérifier séparément le SHA GitHub, le SHA public, les
empreintes des fichiers modifiés et le statut Railway du même SHA, puis la
durée réellement observée en navigateur mobile. Aucun succès d'un ancien
commit ne vaut preuve pour cette nouvelle correction.

## Résultats de validation locale

- La suite de 31 tests s'est terminée en environ 171 secondes : 30 réussites
  et une assertion Admin exécutée avant la fin du chargement de sa fiche.
  L'attente du test a été corrigée sans diminuer ses exigences. La relance
  isolée des deux tests Admin a ensuite réussi, dont le scénario complet
  PostgreSQL / connexion authentifiée / prix / statistiques / fiche privée.
- Les tests de démarrage confirment la visibilité après trois secondes et
  un retrait après quatre secondes, également avec mouvement réduit et en
  mode installé. Un catalogue retardé reste couvert jusqu'à sa vraie disponibilité.
- Le contrôle supplémentaire sur l'aperçu proxifié a mesuré une présentation
  de 4,004 s (normal), 4,004 s (réseau ralenti) et 4,001 s (installé simulé).
  Les cartes étaient disponibles en parallèle en 0,222 s, 0,402 s et 0,219 s.
- Les 35 fiches, le logo chargé, l'ouverture des services financiers, le
  respect du DNT et la reprise après une page hors connexion ont été contrôlés.
- Aucun téléphone Android physique n'était disponible : il s'agit de vrais
  essais Chromium avec interface tactile et format mobile simulés, pas d'un
  essai sur un appareil du propriétaire.

Les captures et mesures sont conservées dans le répertoire généré ignoré
par Git. La publication de cette correction doit encore être vérifiée par le
SHA et le comportement du site officiel ; ces résultats locaux ne la prouvent pas.
