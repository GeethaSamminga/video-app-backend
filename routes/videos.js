const express = require('express');
const router  = express.Router();
const Video   = require('../models/Video');
const { protect, authorize } = require('../middleware/auth');
const { upload, cloudinary, uploadToCloudinary } = require('../config/cloudinary');

/* analyzeSensitivity */
function analyzeSensitivity() {
  const score = Math.random();
  return {
    score,
    status: score > 0.8 ? 'flagged' : 'safe',
    details: {
      violence: score > 0.8 ? 'detected' : 'none',
      adult:    score > 0.9 ? 'detected' : 'none',
    },
  };
}

//POST /api/videos/upload
router.post('/upload', protect, authorize('editor', 'admin'), upload.single('video'), async (req, res) => {
  req.socket.setTimeout(0);
  try {
    const { title, description, category } = req.body;
    if (!req.file) return res.status(400).json({ message: 'No video file provided' });

    let cloudResult;
    try {
      cloudResult = await uploadToCloudinary(req.file.buffer);
    } catch (cloudErr) {
      console.error('Cloudinary upload error:', cloudErr);
      return res.status(500).json({ message: `Cloudinary error: ${cloudErr.message}` });
    }

    const video = new Video({
      title, description, category,
      cloudinaryId:  cloudResult.public_id,
      cloudinaryUrl: cloudResult.secure_url,
      fileSize:      cloudResult.bytes    || req.file.size || 0,
      duration:      cloudResult.duration || 0,
      format:        req.file.mimetype,
      owner:         req.user._id,
      status:        'processing',
    });
    await video.save();

    const io = req.app.get('io');
    if (io) io.to(req.user._id.toString()).emit('processing', { videoId: video._id });

    setTimeout(async () => {
      const analysis = analyzeSensitivity();
      video.status             = analysis.status;
      video.sensitivityScore   = analysis.score;
      video.sensitivityDetails = analysis.details;
      await video.save();

      if (io) {
        io.to(req.user._id.toString()).emit('processing_done', {
          videoId: video._id,
          status:  analysis.status,
          details: analysis.details,
        });
      }
    }, 3000);

    res.status(201).json(video);
  } catch (err) {
    console.error('Upload route error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/videos
// admin → all videos | editor → own videos | viewer → assigned videos only
router.get('/', protect, async (req, res) => {
  try {
    const { status, category } = req.query;
    let filter = {};

    if (req.user.role === 'editor') {
      filter.owner = req.user._id;
    } else if (req.user.role === 'viewer') {
      filter.assignedTo = req.user._id;
    }

    if (status)   filter.status   = status;
    if (category) filter.category = category;

    const videos = await Video.find(filter).sort({ createdAt: -1 }).populate('owner', 'name email');
    res.json(videos);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/videos/:id
// Access: owner, admin, or assigned viewer
router.get('/:id', protect, async (req, res) => {
  try {
    const video = await Video.findById(req.params.id).populate('owner', 'name email');
    if (!video) return res.status(404).json({ message: 'Video not found' });

    const isOwner    = video.owner._id.toString() === req.user._id.toString();
    const isAdmin    = req.user.role === 'admin';
    const isAssigned = (video.assignedTo || []).map(String).includes(req.user._id.toString());

    if (!isOwner && !isAdmin && !isAssigned) {
      return res.status(403).json({ message: 'Access denied' });
    }
    res.json(video);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── POST /api/videos/:id/assign
// Grant a viewer access to watch this video
router.post('/:id/assign', protect, authorize('editor', 'admin'), async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ message: 'Video not found' });

    const { userId } = req.body;
    if (!userId) return res.status(400).json({ message: 'userId is required' });

    if (!video.assignedTo) video.assignedTo = [];
    // Avoid duplicate assignments
    if (!video.assignedTo.map(String).includes(String(userId))) {
      video.assignedTo.push(userId);
      await video.save();
    }
    res.json({ message: 'Video assigned', assignedTo: video.assignedTo });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── DELETE /api/videos/:id/assign/:userId
// Remove a viewer's access to this video
router.delete('/:id/assign/:userId', protect, authorize('editor', 'admin'), async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ message: 'Video not found' });

    video.assignedTo = (video.assignedTo || []).filter(id => String(id) !== req.params.userId);
    await video.save();
    res.json({ message: 'Access removed', assignedTo: video.assignedTo });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── DELETE /api/videos/:id
// Delete video from both Cloudinary and MongoDB
router.delete('/:id', protect, authorize('editor', 'admin'), async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ message: 'Video not found' });

    if (video.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    await cloudinary.uploader.destroy(video.cloudinaryId, { resource_type: 'video' });
    await video.deleteOne();
    res.json({ message: 'Video deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
