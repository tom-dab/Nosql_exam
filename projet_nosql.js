use("Amazon");

// ── PARTIE 1 - Ex 1.1 : Adresses ──────────────────────────────────────────

const adresses = [
  { street: "12 rue de Rivoli", city: "Paris", zip: "75001", country: "France" },
  { street: "3 place Bellecour", city: "Lyon", zip: "69002", country: "France" },
  { street: "8 rue Sainte-Catherine", city: "Bordeaux", zip: "33000", country: "France" },
  { street: "20 avenue Foch", city: "Lille", zip: "59000", country: "France" },
  { street: "5 rue de la Paix", city: "Marseille", zip: "13001", country: "France" },
];

db.Users.find({}).toArray().forEach(user => {
  db.Users.updateOne(
    { _id: user._id },
    { $set: { address: adresses[Math.floor(Math.random() * adresses.length)] } }
  );
});

// ── PARTIE 1 - Ex 1.1 : Membership ────────────────────────────────────────

db.Users.updateMany({}, { $set: { membership: "standard" } });

const ids = db.Users.find({}, { _id: 1 }).toArray();
const premiumIds = ids.slice(0, Math.floor(ids.length * 0.3)).map(u => u._id);
db.Users.updateMany({ _id: { $in: premiumIds } }, { $set: { membership: "premium" } });

// ── PARTIE 1 - Ex 1.2 : Orders ────────────────────────────────────────────

db.Carts.find().toArray().forEach(cart => {
  let total = 0;
  cart.items.forEach(item => { total += item.price * item.quantity; });

  db.orders.insertOne({
    userId: cart.userId,
    items: cart.items,
    total_amount: parseFloat(total.toFixed(2)),
    status: "processing",
    order_date: new Date(Date.now() - Math.floor(Math.random() * 90) * 24 * 60 * 60 * 1000)
  });
});

// Passer 70% des commandes en "completed" pour les agrégations
const ordersIds = db.orders.find({}, { _id: 1 }).toArray();
const completedIds = ordersIds.slice(0, Math.floor(ordersIds.length * 0.7)).map(o => o._id);
db.orders.updateMany({ _id: { $in: completedIds } }, { $set: { status: "completed" } });

// ── PARTIE 2 - Ex 2.1 : Wishlists ─────────────────────────────────────────

const users = db.Users.find({}, { _id: 1 }).toArray();
const products = db.Products.find({}, { _id: 1 }).toArray();

users.forEach(u => {
  const shuffled = products.sort(() => Math.random() - 0.5);
  const count = Math.floor(Math.random() * 6) + 5;
  db.wishlists.insertOne({
    userId: u._id,
    products: shuffled.slice(0, count).map(p => p._id)
  });
});

// ── PARTIE 2 - Ex 2.2 : Browsing history ──────────────────────────────────

const allUsers = db.Users.find({}, { _id: 1 }).toArray();
const allProducts = db.Products.find({}, { _id: 1 }).toArray();

for (let i = 0; i < 20; i++) {
  db.browsing_history.insertOne({
    userId: allUsers[Math.floor(Math.random() * allUsers.length)]._id,
    productId: allProducts[Math.floor(Math.random() * allProducts.length)]._id,
    viewed_at: new Date(Date.now() - Math.floor(Math.random() * 30) * 24 * 60 * 60 * 1000)
  });
}

// ── PARTIE 3 - Ex 3.1 : CA mensuel ────────────────────────────────────────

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
]);

// ── PARTIE 3 - Ex 3.2 : Paires de produits achetés ensemble ───────────────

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
]);

// ── PARTIE 4 - Ex 4.1 : Index sur Reviews ─────────────────────────────────

db.Reviews.createIndex({ createdAt: 1, rating: -1 });
db.Reviews.getIndexes();

// ── PARTIE 4 - Ex 4.2 : Index sur browsing_history ────────────────────────

db.browsing_history.createIndex({ userId: 1, viewed_at: -1 });
db.browsing_history.getIndexes();
