# Rapport — Mini-projet NoSQL MongoDB
**Cours de RIBEZZI Valentin — 2025/2026**

---

## Introduction

Dans ce projet, on travaille sur une base MongoDB appelée `Amazon`. Au départ elle contient quatre collections : `Users`, `Products`, `Carts` et `Reviews`. L'objectif est de l'enrichir, d'y ajouter de nouvelles collections, d'écrire des requêtes d'agrégation et de mettre en place des index pour optimiser les accès.

---

## Partie 1 — Enrichissement des données

### 1.1 Ajout de champs sur les utilisateurs

On devait ajouter deux champs à chaque document de la collection `Users`.

**Le champ `address`** : j'ai choisi de stocker l'adresse directement dans le document utilisateur sous forme de sous-document, plutôt que de créer une collection séparée. Une adresse appartient à un utilisateur, elle n'a pas vraiment de sens toute seule. En faisant comme ça, quand on récupère un utilisateur on a directement son adresse sans avoir à faire de jointure.

```json
{
  "address": {
    "street": "12 rue de Rivoli",
    "city": "Paris",
    "zip": "75001",
    "country": "France"
  }
}
```

**Le champ `membership`** : pour attribuer le statut `"premium"` à 30 % des utilisateurs et `"standard"` au reste, j'ai procédé en deux étapes. D'abord un `updateMany` qui passe tout le monde en `"standard"`, ensuite on récupère les IDs de tous les utilisateurs, on en prend 30 % et on les repasse en `"premium"` avec un seul `updateMany` + `$in`. C'est plus propre que de faire un update par utilisateur.

### 1.2 Création de la collection `orders`

Pour créer les commandes, j'ai parcouru tous les paniers existants et pour chacun j'ai inséré un document dans `orders`. Le `total_amount` était déjà calculable directement depuis les paniers car le prix de chaque article y est déjà stocké — pas besoin de faire un `$lookup` sur `Products`. J'ai juste fait `price × quantity` pour chaque item et tout additionné.

```json
{
  "userId": "ObjectId(...)",
  "items": [
    { "productId": "ObjectId(...)", "quantity": 1, "price": 499.99 },
    { "productId": "ObjectId(...)", "quantity": 2, "price": 149.99 }
  ],
  "total_amount": 799.97,
  "status": "processing",
  "order_date": "2026-03-22T16:47:16.934Z"
}
```

La date est générée aléatoirement dans les 90 derniers jours pour simuler un historique réaliste.

---

## Partie 2 — Nouvelles collections

### 2.1 Collection `wishlists`

Chaque wishlist est un document avec l'ID de l'utilisateur et un tableau d'ObjectId de produits. J'ai choisi de stocker des références (ObjectId) plutôt que de copier les documents produits entiers, parce que les produits changent souvent (prix, stock). Si on avait copié les données, la wishlist serait rapidement désynchronisée.

```json
{
  "userId": "ObjectId(...)",
  "products": [
    "ObjectId(...)",
    "ObjectId(...)",
    "ObjectId(...)"
  ]
}
```

Chaque utilisateur a entre 5 et 10 produits dans sa liste, tirés au hasard parmi les produits disponibles.

### 2.2 Collection `browsing_history`

Pour l'historique de navigation, chaque visite est un document séparé avec l'utilisateur, le produit consulté et l'horodatage. J'aurais pu regrouper toutes les visites d'un utilisateur dans un seul document, mais ça devient vite problématique quand un utilisateur visite beaucoup de pages (les documents MongoDB ont une taille limite). Un document par visite c'est plus simple et ça tient mieux à l'échelle.

```json
{
  "userId": "ObjectId(...)",
  "productId": "ObjectId(...)",
  "viewed_at": "2026-05-10T14:23:00.000Z"
}
```

20 entrées ont été générées aléatoirement sur les 30 derniers jours.

---

## Partie 3 — Requêtes d'agrégation

### 3.1 Chiffre d'affaires mensuel

Le pipeline filtre d'abord les commandes avec le statut `"completed"`, extrait le mois et l'année depuis `order_date`, regroupe par mois/année en sommant les montants, puis trie chronologiquement.

```js
db.orders.aggregate([
  { $match: { status: "completed" } },
  { $project: {
      year: { $year: "$order_date" },
      month: { $month: "$order_date" },
      total_amount: 1
  }},
  { $group: {
      _id: { year: "$year", month: "$month" },
      chiffre_affaires: { $sum: "$total_amount" }
  }},
  { $sort: { "_id.year": 1, "_id.month": 1 } }
])
```

**Résultat obtenu :**
```json
{
  "_id": { "year": 2026, "month": 3 },
  "chiffre_affaires": 829.97
}
```

On n'a qu'un seul mois dans les résultats parce que les dates aléatoires ont toutes atterri en mars 2026. Avec plus de données sur une plus longue période, on aurait un résultat par mois.

### 3.2 Paires de produits achetés ensemble

C'est la requête la plus complexe du projet. L'idée est de croiser chaque produit d'une commande avec tous les autres produits de cette même commande, pour compter combien de fois deux produits apparaissent ensemble.

Pour ça, j'ai utilisé une auto-jointure : on fait un `$lookup` de la collection `orders` sur elle-même (même `_id`), ce qui nous donne accès à tous les items de la même commande. Le `$match` avec `$lt` sur la représentation en chaîne des ObjectId sert à éviter les doublons — sans ça on aurait la paire (A,B) et (B,A) comptées séparément.

```js
db.orders.aggregate([
  { $project: { produits: "$items.productId" } },
  { $unwind: "$produits" },
  { $lookup: { from: "orders", localField: "_id", foreignField: "_id", as: "self" } },
  { $unwind: "$self" },
  { $unwind: "$self.items" },
  { $match: { $expr: { $lt: [
      { $toString: "$produits" },
      { $toString: "$self.items.productId" }
  ]}}},
  { $group: {
      _id: { produit1: "$produits", produit2: "$self.items.productId" },
      occurrences: { $sum: 1 }
  }},
  { $sort: { occurrences: -1 } },
  { $limit: 10 }
])
```

**Résultat obtenu :**
```json
[
  { "_id": { "produit1": "ObjectId('...e74')", "produit2": "ObjectId('...e75')" }, "occurrences": 2 },
  { "_id": { "produit1": "ObjectId('...e73')", "produit2": "ObjectId('...e74')" }, "occurrences": 2 },
  { "_id": { "produit1": "ObjectId('...e73')", "produit2": "ObjectId('...e75')" }, "occurrences": 2 }
]
```

Les 3 paires de produits ont chacune été commandées ensemble 2 fois, ce qui est cohérent avec le petit volume de données disponibles.

---

## Partie 4 — Indexation

### 4.1 Index sur `Reviews`

La requête à optimiser filtre les avis par date et les trie par note décroissante. Sans index, MongoDB est obligé de lire tous les documents de la collection pour trouver ceux qui correspondent, ce qu'on appelle un Collection Scan.

J'ai créé un index composé qui couvre les deux opérations à la fois :

```js
db.Reviews.createIndex({ createdAt: 1, rating: -1 })
```

Le champ de filtre (`createdAt`) est en premier dans l'index, le champ de tri (`rating`) en second avec l'ordre décroissant qui correspond au `sort({ rating: -1 })`. Grâce à ça, MongoDB peut utiliser l'index pour filtrer ET trier sans étape supplémentaire.

```js
db.Reviews.getIndexes()
// Résultat : { key: { createdAt: 1, rating: -1 }, name: 'createdAt_1_rating_-1' }
```

### 4.2 Index sur `browsing_history`

La requête cible les dernières visites d'un utilisateur spécifique, triées de la plus récente à la plus ancienne.

```js
db.browsing_history.createIndex({ userId: 1, viewed_at: -1 })
```

Même logique que l'index précédent : filtre sur `userId` en premier, tri sur `viewed_at` décroissant en second. MongoDB peut ainsi aller directement aux documents de l'utilisateur concerné et les retourner dans le bon ordre, sans avoir à scanner toute la collection.

```js
db.browsing_history.getIndexes()
// Résultat : { key: { userId: 1, viewed_at: -1 }, name: 'userId_1_viewed_at_-1' }
```

---

## Conclusion

Ce projet m'a permis de mettre en pratique les bases de MongoDB vues en cours. Les points les plus intéressants ont été les choix de modélisation (quand embarquer, quand référencer) et les pipelines d'agrégation, notamment la requête des paires de produits qui nécessite une auto-jointure. L'indexation est finalement assez intuitive une fois qu'on comprend que l'ordre des champs dans l'index doit correspondre à l'ordre filtre → tri de la requête.
