// routes/donations.js or similar
const express = require('express');
const router = express.Router();
const Donation = require('../models/Donation'); // Your MongoDB schema
const mongoose = require('mongoose');

// POST /donations/:id/donate
router.post('/:id/donate', async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, donorName } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid campaign ID' });
    }

    const donation = await Donation.findById(id);

    if (!donation) {
      return res.status(404).json({ message: 'Campaign not found' });
    }

    // Add donation info to campaign's donors array
    donation.donors.push({
      name: donorName || 'Anonymous',
      amount: amount || 0,
      date: new Date(),
    });

    // Increase totalDonated
    donation.totalDonated += Number(amount);

    await donation.save();

    res.status(200).json({ message: 'Donation recorded successfully' });
  } catch (err) {
    console.error('Error saving donation:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
