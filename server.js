/**
 * server.js — Main entry point for the backend
 *
 * Sets up Express, Socket.io, MongoDB connection, and registers all routes.
 * Uses HTTP server (not just Express) so Socket.io can share the same port.
 */

require('dotenv').config(); // Load .env variables (MONGO_URI, JWT_SECRET, etc.)
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

const authRoutes  = require('./routes/auth');
const videoRoutes = require('./routes/videos');
const adminRoutes = require('./routes/admin');

const app    = express();
const server = http.createServer(app); // Wrap Express in HTTP server for Socket.io

// ── Socket.io setup ──────────────────────────────────────────────────────────
// Allow connections from the React frontend (both Vite default ports)
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

// Make io available inside route handlers via req.app.get('io')
app.set('io', io);

// ── Middleware ────────────────────────────────────────────────────────────────
// Allow cross-origin requests from the frontend (CORS)
app.use(cors({
  origin: [
    'http://localhost:5173',
    'http://localhost:5174',
    'https://video-app-frontend-two.vercel.app',
  ],
  credentials: true,
}));

// Parse incoming JSON and URL-encoded bodies (limit prevents huge payloads)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth',   authRoutes);   // Register, Login
app.use('/api/videos', videoRoutes);  // Upload, List, Stream, Delete, Assign
app.use('/api/admin',  adminRoutes);  // User management (admin only)

// ── Socket.io events ──────────────────────────────────────────────────────────
// Each user joins a private room using their MongoDB user ID.
// The video upload route emits events to this room for real-time progress updates.
io.on('connection', (socket) => {
  socket.on('join', (userId) => {
    socket.join(userId); // User joins their own room
  });
  socket.on('disconnect', () => {});
});

// ── Global error handlers ─────────────────────────────────────────────────────
// Prevent the server from crashing on unhandled async errors
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

// ── Database + Start ──────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    server.listen(process.env.PORT || 5000, () => {
      console.log(`Server running on port ${process.env.PORT || 5000}`);
    });
  })
  .catch((err) => console.error('MongoDB connection error:', err));
