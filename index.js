const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { MongoClient, ServerApiVersion } = require('mongodb');

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB URI
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.wkjgnxe.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// MongoClient Setup
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// Main function to connect and define routes
async function run() {
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME);
    const exampleCollection = db.collection('example');

    console.log('✅ Connected to MongoDB');

    // Example Route
    app.get('/', async (req, res) => {
      res.send(' API is working and MongoDB is connected!');
    });

    // Get all documents from example collection
    app.get('/example', async (req, res) => {
      const items = await exampleCollection.find().toArray();
      res.send(items);
    });

    // Add a new document to example collection
    app.post('/example', async (req, res) => {
      const item = req.body;
      const result = await exampleCollection.insertOne(item);
      res.send(result);
    });
  } catch (error) {
    console.error(' Failed to connect:', error);
  }
}

run();

// Start server
app.listen(port, () => {
  console.log(` Server running on localhost:${port}`);
});
