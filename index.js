const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const fs = require('fs');
const path = require('path');

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.wkjgnxe.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME);
    const usersCollection = db.collection('users');
    const petsCollection = db.collection('pets');

    console.log('✅ Connected to MongoDB');

    app.get('/', (req, res) => {
      res.send('🚀 Pet Adoption Platform API is running!');
    });

    app.get('/users', async (req, res) => {
      const users = await usersCollection.find().toArray();
      res.send(users);
    });

    app.post('/users', async (req, res) => {
      const user = req.body;
      const exists = await usersCollection.findOne({ email: user.email });
      if (exists)
        return res.status(409).send({ message: 'User already exists' });
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    // GET /api/pets with search, category, pagination
    app.get('/api/pets', async (req, res) => {
      const search = req.query.search || '';
      const category = req.query.category || '';
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 6;
      const skip = (page - 1) * limit;

      const filter = {
        adopted: false,
        name: { $regex: search, $options: 'i' },
        ...(category && { category }),
      };

      const pets = await petsCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray();

      res.send(pets);
    });

    // Get single pet by MongoDB ObjectId
    app.get('/api/pets/:id', async (req, res) => {
      try {
        const pet = await petsCollection.findOne({
          _id: new ObjectId(req.params.id),
        });
        pet ? res.send(pet) : res.status(404).send({ message: 'Not found' });
      } catch (error) {
        res.status(400).send({ message: 'Invalid ID format' });
      }
    });

    // Save adoption request
    app.post('/api/adoptions', async (req, res) => {
      const adoption = req.body;
      const result = await db.collection('adoptions').insertOne(adoption);
      res.send(result);
    });

    // Seed pets data from public/pets.json
    app.post('/api/pets/seed', async (req, res) => {
      try {
        const filePath = path.join(__dirname, '../client/public/pets.json'); // adjust path if needed
        const rawData = fs.readFileSync(filePath, 'utf-8');
        const pets = JSON.parse(rawData).map(p => ({
          ...p,
          adopted: false,
          createdAt: new Date(p.createdAt || Date.now()),
        }));

        await petsCollection.deleteMany({});
        const result = await petsCollection.insertMany(pets);

        res.send({ message: `✅ Inserted ${result.insertedCount} pets` });
      } catch (error) {
        console.error('❌ Error seeding pets:', error.message);
        res.status(500).send({ error: 'Failed to seed pets' });
      }
    });
  } catch (err) {
    console.error('❌ MongoDB connection error:', err);
  }
}

run();

app.listen(port, () => {
  console.log(`🚀 Server listening at http://localhost:${port}`);
});
