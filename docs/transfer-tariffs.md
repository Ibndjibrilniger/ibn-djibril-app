# Tarifs et commissions des transferts

## Périmètre

Extension du module de transfert déjà utilisé par l’accueil et le tableau
public. Aucun transfert d’argent, connexion à un compte financier, paiement
ou taux de marché automatique n’est activé. Les tarifs affichés sont ceux de
l’établissement, pas une affirmation des frais officiels des prestataires.
Les listes de pays, liens de service et coordonnées restent conservées.

L’ordre demandé est **ancien module de sélection pays/prestataires en haut,
puis affiche tarifaire en dessous**, dans la même fenêtre. Le logo et le nom
officiels figurent aussi dans l’en-tête de l’ancien module. Les calculateurs
existants restent disponibles dans le volet « Calculer les frais d’une opération ».

L’affiche intégrée est du texte HTML avec tableaux alignés, logos disponibles,
conditions, dates et références existantes. Les services sans logo officiel
fourni utilisent des initiales textuelles, pas un faux logo. Le PNG haute définition
est produit par le même moteur partagé que celui utilisé dans l’Admin.

Tant que la fenêtre est visible, les données publiées sont relues toutes les
30 secondes, ainsi qu’à l’ouverture, au retour de visibilité et de connexion.
Dans un autre onglet du même navigateur, une publication Admin notifie immédiatement
la fenêtre ouverte ; si le stockage du navigateur est indisponible, le contrôle
périodique reste actif. Un brouillon ne modifie jamais les valeurs publiques.
Un contrôle identique ne réinitialise pas les montants saisis dans le calculateur.

Chaque téléchargement ou partage public relit encore les tarifs publiés avant
de produire le PNG. Aucune affiche mise en cache hors connexion n’est présentée
comme actuelle ou partagée automatiquement. Les boutons publics permettent le
téléchargement/l’enregistrement du fichier et le partage avec repli explicite
vers le téléchargement si le navigateur refuse ou ne prend pas en charge
le partage natif. Une annulation ne simule jamais un envoi réussi.

## PostgreSQL et publication

Le serveur utilise la connexion PostgreSQL existante. L’initialisation ajoute
uniquement `transfer_tariffs` et `transfer_tariff_history`. Elle ne recrée pas
la base, ne touche pas aux produits, prix ou sessions et ne modifie aucun secret.
Les services initiaux sont insérés une fois, avec `ON CONFLICT DO NOTHING`.
Un redémarrage ne remplace jamais les tarifs configurés.

Chaque service conserve un brouillon et un instantané publié distincts, avec
révision, dates et historique. Une écriture et son audit sont atomiques dans
une même instruction PostgreSQL. Le contrôle de révision refuse les modifications
concurrentes plutôt que d’écraser le travail d’un autre écran. Les actions sont
attribuées à l’administrateur réellement connecté.

Une publication future conserve le tarif précédent jusqu’à la date d’effet.
Dépublier ou désactiver retire immédiatement le service des réponses publiques
en ligne. Une copie hors ligne ne peut garantir le retrait instantané : elle
est explicitement signalée comme potentiellement périmée.

## Calculs

MyNITA et Amanata : 3 % de 1 000 à 200 000 FCFA, 2 % de **200 001** à
1 000 000 FCFA, 1,5 % de 1 000 001 à 3 000 000 FCFA. La seconde borne
basse couvre explicitement le trou présent dans le texte initial entre
200 000 et 201 000 FCFA. Les tranches configurables doivent se suivre sans
trou ni chevauchement ; hors des bornes publiées, aucun tarif n’est inventé.

Wave : dépôt/retrait à zéro, retrait proposé limité à 25 000 FCFA. Tous ces
champs restent modifiables dans l’Admin.

Les autres services restent « Tarif à confirmer » tant que les frais ou taux
nécessaires ne sont pas renseignés. Un taux manuel exprime les FCFA pour
une unité source (USDT ou NGN). Les conversions et commissions sont arrondies
au franc FCFA le plus proche, information affichée au calcul.

La même logique valide les paramètres côté Admin, affiche une estimation
immédiate et recalcule côté serveur à partir du tarif actuellement publié.
Un résultat hors ligne reste une estimation non validée. Les calculs ne sont
pas journalisés comme données de transaction.

## Administration et affiche

Depuis l’Admin existant, ouvrir **Gérer les tarifs de transfert** :

1. Ajouter ou modifier le service, ses frais, tranches, limites et conditions.
2. Enregistrer le brouillon ; cette opération ne publie pas les modifications.
3. Publier, programmer, dépublier ou désactiver selon le besoin.
4. Consulter l’historique, y compris les pages précédentes.
5. Générer l’affiche : le navigateur relit les seuls tarifs publiés et produit
   un vrai PNG de 1 800 pixels de large avec hauteur adaptée au contenu.

L’affiche utilise le logo inchangé, les coordonnées publiques et le NIF lisible
sur ce même logo déjà présent dans l’application. Aucun identifiant n’est
inventé ; cette reprise graphique n’est pas une validation par une autorité fiscale.
La photo source limite toujours la finesse du logo lui-même ; les textes
générés sont dessinés nettement à la résolution de l’affiche.

Sur Android compatible, les boutons de partage ouvrent le sélecteur natif
avec le fichier PNG. Le site ne peut pas forcer le choix d’une application.
Sans partage de fichiers, le PNG est téléchargé et doit être joint manuellement
à WhatsApp ou Facebook ; aucun envoi automatique à un tiers n’est effectué.

## Sécurité et vérification

Les pages/fichiers/API Admin gardent la session existante. Les écritures exigent
un jeton anti-CSRF et une origine correspondante. Les requêtes SQL utilisent des
paramètres. Les données privées et les tarifs en ligne ne passent pas dans le
cache du Service Worker.

Tests ajoutés : calculs/exemples/bornes, refus des paramètres invalides, Wave,
publication et programmation, conflits, permissions, audit et réinitialisation
sans perte ; puis connexion Admin réelle, édition/publication, lecture publique,
calculs, réseau indisponible/reprise et téléchargement PNG sur deux formats
d’écran. Les tests utilisent PostgreSQL dans une transaction isolée annulée.
Un navigateur mobile simulé n’est pas un téléphone Android physique.

La suite complète a terminé avec **51 tests réussis, zéro échec** après
adaptation des anciens serveurs statiques de test au nouvel endpoint. Ces
serveurs annexes présentent volontairement un catalogue tarifaire vide ; les
tests propres aux tarifs utilisent PostgreSQL réel et l’authentification réelle.
Les ajouts GitHub préexistants (Wi-Fi Business, sessions persistantes, navigation
mobile et démarrage sans délai artificiel) ont été réintégrés sans écrasement
des historiques Git.

La validation Railway exige le statut du commit réellement servi et un contrôle
fonctionnel séparé. Aucun compte Admin de production n’est contourné pour
simuler une vérification privée.
