import mongoose from 'mongoose';
import { env } from './env.js';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

const registerListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log(`[db] MongoDB connected (${mongoose.connection.name || 'default'})`);
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[db] MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[db] MongoDB disconnected');
  });
};

export const connectDB = async () => {
  registerListeners();

  if (!env.mongodbUri) {
    console.warn('[db] MONGODB_URI is not set. Skipping database connection.');
    return false;
  }

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
    });
    return true;
  } catch (err) {
    console.error(`[db] Initial MongoDB connection failed: ${err.message}`);
    return false;
  }
};

export const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

export const getDatabaseStatus = () => {
  const readyState = mongoose.connection.readyState;
  return {
    configured: Boolean(env.mongodbUri),
    status: READY_STATE_LABELS[readyState] || 'unknown',
    readyState,
    name: mongoose.connection.name || null,
    host: mongoose.connection.host || null,
  };
};
