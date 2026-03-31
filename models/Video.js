const mongoose = require('mongoose');

const videoSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    default: '',
  },

  cloudinaryId:  { type: String, required: true },
  cloudinaryUrl: { type: String, required: true },
  thumbnailUrl: { type: String, default: '' },

  fileSize: { type: Number, default: 0 },
  duration: { type: Number, default: 0 },
  format:   { type: String, default: '' },

  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },

  status: {
    type: String,
    enum: ['uploading', 'processing', 'safe', 'flagged'],
    default: 'uploading',
  },

  sensitivityScore:   { type: Number, default: 0 },
  sensitivityDetails: { type: Object, default: {} },

  category: { type: String, default: 'general' },

  assignedTo: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  }],

}, { timestamps: true });

module.exports = mongoose.model('Video', videoSchema);
