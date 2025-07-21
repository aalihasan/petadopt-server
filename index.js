const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const fs = require('fs');
const path = require('path');

require('dotenv').config();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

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
    const donationCollection = db.collection('donationCampaigns');
    const adoptionRequestsCollection = db.collection('adoptionRequests');

    console.log('✅ Connected to MongoDB');

    app.get('/', (req, res) => {
      res.send(' Pet Adoption Platform API is running!');
    });

    app.post('/create-payment-intent', async (req, res) => {
      const { amount } = req.body;

      if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Invalid amount' });
      }

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: Math.round(amount * 100), // amount in cents
          currency: 'usd',
          payment_method_types: ['card'],
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        console.error('Payment Intent Error:', error);
        res.status(500).json({ error: 'Failed to create payment intent' });
      }
    });

    // Existing user routes...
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

    // Existing pets routes...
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

    app.post('/api/adoptionrequests', async (req, res) => {
      try {
        const adoptionData = req.body;
        const result = await adoptionRequestsCollection.insertOne(adoptionData);
        res
          .status(201)
          .json({ message: 'Request saved', insertedId: result.insertedId });
      } catch (err) {
        console.error('Adoption request save error:', err); // <-- এটা দিন
        res.status(500).json({ message: 'Failed to save adoption request' });
      }
    });

    app.get('/api/adoptionrequests', async (req, res) => {
      try {
        const requests = await adoptionRequestsCollection.find().toArray();
        res.status(200).json(requests);
      } catch (err) {
        console.error('Failed to fetch adoption requests:', err);
        res.status(500).json({ message: 'Failed to fetch adoption requests' });
      }
    });

    // PATCH: Update adoption request status (accept/reject)
    app.patch('/api/adoptionrequests/:id', async (req, res) => {
      const id = req.params.id;
      const { status } = req.body;

      if (!['accepted', 'rejected'].includes(status)) {
        return res.status(400).send({ message: 'Invalid status' });
      }

      const result = await adoptionRequestsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status } }
      );

      if (result.modifiedCount > 0) {
        res.send({ success: true, message: `Request ${status}` });
      } else {
        res.status(404).send({ message: 'Request not found or unchanged' });
      }
    });

    // Add a pet
    app.post('/api/addpets', async (req, res) => {
      const pet = req.body;

      try {
        const db = client.db(process.env.DB_NAME); // Make sure DB_NAME is set in .env (e.g., petAdoptionDB)
        const addPetsCollection = db.collection('addpets'); // Collection name is "addpets"

        // Add default fields
        pet.createdAt = new Date();
        pet.adopted = false;

        const result = await addPetsCollection.insertOne(pet);

        res.status(201).send({
          message: 'Pet added successfully',
          insertedId: result.insertedId,
        });
      } catch (error) {
        console.error('❌ Failed to add pet:', error.message);
        res.status(500).send({ message: 'Failed to add pet' });
      }
    });

    app.get('/api/addpets', async (req, res) => {
      try {
        const db = client.db(process.env.DB_NAME); // Your DB name from .env
        const addPetsCollection = db.collection('addpets');

        const pets = await addPetsCollection
          .find()
          .sort({ createdAt: -1 })
          .toArray(); // newest first

        res.send(pets);
      } catch (error) {
        console.error('❌ Failed to fetch pets:', error.message);
        res.status(500).send({ message: 'Failed to fetch pets' });
      }
    });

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

    // --- NEW ROUTES START ---

    // Update a pet in MongoDB
    app.patch('/api/addpets/:id', async (req, res) => {
      const id = req.params.id;
      const updateData = req.body;

      try {
        const db = client.db(process.env.DB_NAME);
        const addPetsCollection = db.collection('addpets');

        const result = await addPetsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData }
        );

        if (result.matchedCount === 0) {
          return res.status(404).send({ message: 'Pet not found' });
        }

        res.send({ message: 'Pet updated successfully' });
      } catch (error) {
        console.error('❌ Update pet error:', error.message);
        res.status(500).send({ message: 'Failed to update pet' });
      }
    });

    // Delete pet from addpets collection
    app.delete('/api/addpets/:id', async (req, res) => {
      const id = req.params.id;

      try {
        const db = client.db(process.env.DB_NAME);
        const addPetsCollection = db.collection('addpets');

        const result = await addPetsCollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (result.deletedCount === 0) {
          return res.status(404).send({ message: 'Pet not found' });
        }

        res.send({ message: 'Pet deleted successfully' });
      } catch (error) {
        console.error('❌ Delete pet error:', error.message);
        res.status(500).send({ message: 'Failed to delete pet' });
      }
    });

    // Mark pet as adopted and record adoption
    app.post('/api/adoptions', async (req, res) => {
      const adoption = req.body;
      if (!adoption.petId || !adoption.adopterName) {
        return res
          .status(400)
          .send({ message: 'Missing required adoption info' });
      }

      try {
        const db = client.db(process.env.DB_NAME);
        const addPetsCollection = db.collection('addpets');
        const adoptionsCollection = db.collection('adoptions');

        // Update pet adopted status
        const updateResult = await addPetsCollection.updateOne(
          { _id: new ObjectId(adoption.petId) },
          { $set: { adopted: true } }
        );

        if (updateResult.matchedCount === 0) {
          return res.status(404).send({ message: 'Pet not found' });
        }

        // Insert adoption record
        adoption.adoptedAt = adoption.adoptedAt || new Date();
        const insertResult = await adoptionsCollection.insertOne(adoption);

        res.send({
          message: 'Pet marked as adopted and adoption recorded',
          adoptionId: insertResult.insertedId,
        });
      } catch (error) {
        console.error('❌ Adoption error:', error.message);
        res.status(500).send({ message: 'Failed to record adoption' });
      }
    });

    // 0. Create a new donation campaign
    app.post('/donations', async (req, res) => {
      try {
        const donationData = req.body;

        // Add server-side created time
        donationData.createdAt = new Date();
        donationData.donatedAmount = 0;
        donationData.donations = [];

        const result = await donationCollection.insertOne(donationData);

        res.status(201).send({
          message: 'Donation campaign created successfully',
          insertedId: result.insertedId,
        });
      } catch (error) {
        console.error('❌ Failed to create donation campaign:', error.message);
        res.status(500).send({ message: 'Failed to create donation campaign' });
      }
    });

    // PATCH /donations/pause/:id
    app.patch('/donations/pause/:id', async (req, res) => {
      const { id } = req.params;
      const { paused } = req.body;

      if (typeof paused !== 'boolean') {
        return res.status(400).json({ message: 'Invalid pause value' });
      }

      try {
        const updateResult = await donationCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { paused } }
        );

        if (updateResult.matchedCount === 0) {
          return res
            .status(404)
            .json({ message: 'Donation campaign not found' });
        }

        res.json({
          message: `Campaign ${paused ? 'paused' : 'resumed'} successfully`,
        });
      } catch (error) {
        console.error('Error updating pause status:', error);
        res.status(500).json({ message: 'Failed to update pause status' });
      }
    });

    // --- NEW ROUTES END ---
    app.get('/api/adoptions', async (req, res) => {
      try {
        const db = client.db(process.env.DB_NAME);
        const adoptionsCollection = db.collection('adoptions');

        const adoptions = await adoptionsCollection.find().toArray();
        res.send(adoptions);
      } catch (error) {
        console.error('Failed to fetch adoptions:', error);
        res.status(500).send({ message: 'Failed to fetch adoptions' });
      }
    });

    // Seed pets data (existing)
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

    // ====== Donation Campaigns Routes Start ======

    // 1. Get donation campaigns with pagination (infinite scroll)
    app.get('/donations', async (req, res) => {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 6;
      const skip = (page - 1) * limit;

      try {
        const campaigns = await donationCollection
          .find({})
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .toArray();

        res.send(campaigns);
      } catch (error) {
        res.status(500).send({ message: 'Failed to fetch donation campaigns' });
      }
    });

    // 2. Get single donation campaign by ID
    app.get('/donations/:id', async (req, res) => {
      try {
        const campaign = await donationCollection.findOne({
          _id: new ObjectId(req.params.id),
        });

        if (!campaign) {
          return res.status(404).send({ message: 'Campaign not found' });
        }

        res.send(campaign);
      } catch (error) {
        res.status(400).send({ message: 'Invalid ID format' });
      }
    });

    // 3. Make a donation (update donatedAmount)
    app.post('/donations/:id/donate', async (req, res) => {
      const { amount, donorName } = req.body;
      const { id } = req.params;

      if (!amount || amount <= 0) {
        return res.status(400).send({ message: 'Invalid donation amount' });
      }

      try {
        const update = {
          $inc: { donatedAmount: amount },
          $push: { donations: { donorName, amount, donatedAt: new Date() } },
        };

        const result = await donationCollection.findOneAndUpdate(
          { _id: new ObjectId(id) },
          update,
          { returnDocument: 'after' }
        );

        if (!result.value) {
          return res.status(404).send({ message: 'Campaign not found' });
        }

        res.send({
          message: 'Donation successful',
          donatedAmount: result.value.donatedAmount,
          donations: result.value.donations,
        });
      } catch (error) {
        console.error('🔥 Donation error:', error.message);
        res.status(500).send({ message: 'Failed to update donation' });
      }
    });

    // 4. Get 3 recommended donation campaigns excluding current campaign
    app.get('/donations/recommended/:id', async (req, res) => {
      try {
        const recommended = await donationCollection
          .aggregate([
            {
              $match: {
                _id: { $ne: new ObjectId(req.params.id) },
                adopted: false,
              },
            },
            { $sample: { size: 3 } },
          ])
          .toArray();

        res.send(recommended);
      } catch (error) {
        res
          .status(500)
          .send({ message: 'Failed to fetch recommended campaigns' });
      }
    });

    // ====== Donation Campaigns Routes End ======
    app.post('/donations/:campaignId/refund', async (req, res) => {
      const { campaignId } = req.params;
      const { donationId, donorEmail } = req.body;

      if (!donationId || !donorEmail) {
        return res
          .status(400)
          .json({ message: 'Missing donationId or donorEmail' });
      }

      try {
        const db = client.db(process.env.DB_NAME);
        const donationCollection = db.collection('donationCampaigns');

        // Find campaign
        const campaign = await donationCollection.findOne({
          _id: new ObjectId(campaignId),
        });
        if (!campaign)
          return res.status(404).json({ message: 'Campaign not found' });

        // Filter out the donor's donation
        const updatedDonations = (campaign.donations || []).filter(
          d =>
            !(d._id?.toString() === donationId && d.donorEmail === donorEmail)
        );

        // Calculate updated donatedAmount
        const updatedDonatedAmount = updatedDonations.reduce(
          (sum, d) => sum + d.amount,
          0
        );

        // Update campaign document
        await donationCollection.updateOne(
          { _id: new ObjectId(campaignId) },
          {
            $set: {
              donations: updatedDonations,
              donatedAmount: updatedDonatedAmount,
            },
          }
        );

        res.json({ success: true, message: 'Refund processed' });
      } catch (error) {
        console.error('Refund error:', error);
        res.status(500).json({ message: 'Server error' });
      }
    });

    // POST /donate
    app.post('/api/donate', async (req, res) => {
      const { campaignId, donorName, donorEmail, amount } = req.body;

      if (!campaignId || !amount) {
        return res.status(400).send({ error: 'Missing campaignId or amount' });
      }

      try {
        const db = client.db(process.env.DB_NAME);
        const donationCampaignsCollection = db.collection('donationCampaigns');

        const newDonation = {
          _id: new ObjectId().toString(), // ✅ unique donation ID
          donorName: donorName || 'Anonymous Donor',
          donorEmail,
          amount,
          donatedAt: new Date(),
        };

        // Update the campaign with this new donation
        const result = await donationCampaignsCollection.updateOne(
          { _id: new ObjectId(campaignId) },
          {
            $push: { donations: newDonation },
            $inc: { donatedAmount: amount },
          }
        );

        if (result.modifiedCount === 0) {
          return res.status(404).send({ error: 'Campaign not found' });
        }

        res.send({ success: true, donationId: newDonation._id });
      } catch (err) {
        console.error('Donation error:', err);
        res.status(500).send({ error: 'Internal server error' });
      }
    });

    // admin dashboard setup

    // GET /users/role/:email
    app.get('/users/role/:email', async (req, res) => {
      const email = req.params.email;
      const user = await usersCollection.findOne({ email });
      if (!user) return res.status(404).send({ role: 'user' }); // default role
      res.send({ role: user.role });
    });

    // Promote user to admin
    app.patch('/users/admin/:id', async (req, res) => {
      try {
        const id = req.params.id;
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role: 'admin' } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).send({ message: 'User not found' });
        }

        res.send({ message: 'User promoted to admin' });
      } catch (error) {
        console.error('Admin promotion error:', error.message);
        res.status(500).send({ message: 'Failed to promote user' });
      }
    });

    // Ban a user
    app.patch('/users/ban/:id', async (req, res) => {
      try {
        const id = req.params.id;

        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role: 'banned' } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).send({ message: 'User not found' });
        }

        res.send({ message: 'User banned successfully' });
      } catch (error) {
        console.error('Ban user error:', error.message);
        res.status(500).send({ message: 'Failed to ban user' });
      }
    });
    // Get only admins
    app.get('/users/admins', async (req, res) => {
      const admins = await usersCollection.find({ role: 'admin' }).toArray();
      res.send(admins);
    });

    // Get banned users
    app.get('/users/banned', async (req, res) => {
      const banned = await usersCollection.find({ role: 'banned' }).toArray();
      res.send(banned);
    });

    app.patch('/users/unban/:id', async (req, res) => {
      try {
        const id = req.params.id;

        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role: 'user' } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).send({ message: 'User not found' });
        }

        res.send({ message: 'User unbanned successfully' });
      } catch (error) {
        console.error('Unban error:', error.message);
        res.status(500).send({ message: 'Failed to unban user' });
      }
    });

    // admin dashboad all pets delete and adopted

    // DELETE /api/pets/:id
    app.delete('/api/pets/:id', async (req, res) => {
      const { id } = req.params;
      try {
        const result = await db
          .collection('addpets')
          .deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount > 0) {
          res.send({ success: true, message: 'Pet deleted successfully' });
        } else {
          res.status(404).send({ success: false, message: 'Pet not found' });
        }
      } catch (error) {
        res
          .status(500)
          .send({ success: false, message: 'Delete failed', error });
      }
    });

    app.patch('/api/pets/status/:id', async (req, res) => {
      const { id } = req.params;
      const { status } = req.body;

      try {
        const result = await petsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { status } }
        );
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: 'Failed to update status' });
      }
    });

    // admin donation pause and delete
    // PATCH /donations/pause/:id
    app.patch('/donations/pause/:id', async (req, res) => {
      const { id } = req.params;
      const { paused } = req.body;

      if (typeof paused !== 'boolean') {
        return res.status(400).json({ message: 'Invalid pause value' });
      }

      try {
        const result = await donationCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { paused } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ message: 'Campaign not found' });
        }

        res.json({
          message: `Campaign ${paused ? 'paused' : 'resumed'} successfully`,
        });
      } catch (error) {
        console.error('Error updating pause status:', error);
        res.status(500).json({ message: 'Failed to update pause status' });
      }

      // Top of the file
      const { ObjectId } = require('mongodb');

      app.delete('/donations/:id', async (req, res) => {
        const { id } = req.params;

        try {
          const result = await donationCollection.deleteOne({
            _id: new ObjectId(id),
          });

          if (result.deletedCount === 0) {
            return res.status(404).json({ message: 'Campaign not found' });
          }

          res.json({ message: 'Campaign deleted successfully' });
        } catch (error) {
          console.error('Error deleting campaign:', error);
          res.status(500).json({ message: 'Failed to delete campaign' });
        }
      });

      // Add this route handler somewhere in your Express app

      app.get('/api/adoptions/requests', async (req, res) => {
        try {
          const userId = req.query.userId; // get userId from query string
          if (!userId) {
            return res
              .status(400)
              .json({ message: 'userId query parameter is required' });
          }

          const db = client.db(process.env.DB_NAME);
          const addPetsCollection = db.collection('addpets');
          const adoptionsCollection = db.collection('adoptions');

          // Find all pets added by this user
          const pets = await addPetsCollection
            .find({ ownerId: userId })
            .toArray();

          if (pets.length === 0) {
            return res.json([]); // no pets means no adoption requests
          }

          // Extract all pet IDs
          const petIds = pets.map(pet => pet._id);

          // Find adoption requests for those pets
          const adoptionRequests = await adoptionsCollection
            .find({
              petId: { $in: petIds },
            })
            .toArray();

          return res.json(adoptionRequests);
        } catch (error) {
          console.error('Error fetching adoption requests:', error);
          return res.status(500).json({ message: 'Internal server error' });
        }
      });
    });
  } catch (err) {
    console.error('❌ MongoDB connection error:', err);
  }
}

run();

app.listen(port, () => {
  console.log(`🚀 Server listening at http://localhost:${port}`);
});
