# Audit fonctionnel — Gestion d'élevage avicole

## Usage cible
Petite exploitation de poulets de chair, avec un ou plusieurs propriétaires participant à un lot. Démonstration publique strictement fictive, et mode privé mono-administrateur (pas un SaaS multi-exploitations).

## Référence métier
Les fiches d'exploitation avicole de la FAO recensent les mouvements du cheptel, l'alimentation réellement distribuée, le poids, les soins, les pertes, les ventes, les dépenses et les comptes par cycle. Sources :
- [FAO — Products and profit from poultry, p. 39](https://www.fao.org/fileadmin/user_upload/slm_agronoticias/2012/06-15/Publicacion1.pdf#page=46)
- [FAO — Good practices in poultry production, p. 21 et suiv.](https://www.fao.org/4/y4991e/y4991e00.pdf#page=26)
- [FAO — Poultry Development Review](https://www.fao.org/4/i3531e/i3531e04.pdf)
- [FAO — Farm Business School Handbook, comptes de résultat](https://www.fao.org/fileadmin/user_upload/nr/research-extension/FBSHandbook.pdf#page=124)

## Fonctions
| Besoin concret | État précédent | État de cette version |
|---|---|---|
| Arrivages / propriétaires / quantités initiales | Présent | Conservé ; répartition sans perte par arrondi |
| Disponibilité du stock / mortalités | Présent | Conservé |
| Ventes comptant et crédit, créances et paiements partiels | Présent | Conservé ; agrégats séparés des encaissements |
| Clients et propriétaires | Présent | Conservé ; pas d'informations personnelles dans la démo |
| Don, consommation personnelle | Type prévu en base, aucun moyen de saisie | Disponible, validation transactionnelle du stock |
| Correction mortalité / don / consommation | API seulement | Disponible dans les derniers mouvements ; annulation avec trace, sans suppression |
| Dépenses par lot | Table et vue existantes, pas d'interface | Fonctionnelle, huit catégories et historique |
| Alimentation et croissance | Absent | Journal daté : quantités distribuées, dernier poids moyen mesuré |
| Santé et suivi de conduite | Absent | Soins effectués, vaccination et observations datées ; journal, pas de prescription |
| Historique des lots terminés | Non visible | Rapports par lot, filtres en cours/terminés, accès à la fiche |
| Résultat et encaissements | Coût historique seulement | Achat + dépenses, ventes, argent encaissé, créances, résultat enregistré |
| Export | Absent | CSV des lots filtrés ; protection contre formules de tableur |
| Résilience réseau | Présent en démo | Conservée ; cache et file idempotente, pas de fausse confirmation |
| Authentification privée | Jeton d'accès unique | Conservée ; aucune ouverture des endpoints hors des règles existantes |

## Interprétation des chiffres
- Résultat enregistré = ventes − achat des animaux − dépenses enregistrées. Le résultat d'un lot avec animaux vivants est provisoire ; il n'intègre ni valeur du stock vivant ni charges omises. Ce n'est pas un calcul fiscal ou une garantie de bénéfice.
- Encaissements = paiements confirmés seulement ; créances = sommes restant dues.
- Un poids moyen non renseigné est affiché comme inconnu. Le total d'aliment est la somme des quantités effectivement renseignées, pas un calcul prévisionnel.
- Une sortie non commerciale ne génère pas de recette.
- Les dates des nouvelles écritures doivent être dans le cycle (depuis l'arrivée jusqu'au jour courant).
- Les quantités alimentaires sont stockées en grammes, les montants en centimes.

## À ajouter si passage à une vraie exploitation plus grande
Priorité réelle dépend de l'éleveur : stock physique des aliments (achats/consommations/écarts et inventaires), fournisseurs et bons d'achat, lots/bâtiments multiples, échéances de soins définies par le vétérinaire, courbes de croissance et indice de consommation (nécessitent des pesées et quantités fiables), corrections comptables documentées et remboursements des ventes, contrôle d'accès nominatif, sauvegardes/exports de la comptabilité et politique de données. Ne pas déclarer ces fonctions opérationnelles.

L'élevage de pondeuses nécessite un registre des œufs et de leurs ventes, des cycles de ponte, de la qualité et des pertes. Le porc, le bovin et autres espèces nécessitent des unités, cycles, traitements, reproduction et mouvements spécifiques ; le code actuel présente encore un modèle de lots de poulets de chair. Pour le proposer dans un autre domaine (commerce de stock), réutiliser l'architecture des mouvements, clients et créances, puis adapter les unités et transactions. Ne pas simplement renommer cette application.

## Contrôles
Tests Go HTTP avec PostgreSQL locale, tests frontend et scénario Chromium sur données fictives. La migration 008 est additive, et doit être appliquée avant activation du nouveau frontend. Aucun changement des données ou prestataires de production dans cette branche.
