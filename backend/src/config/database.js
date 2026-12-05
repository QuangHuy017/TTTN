import mongoose from 'mongoose';
import { setTimeout as delay } from 'node:timers/promises';
import { env } from './env.js';
export function isDatabaseUnavailable(error) {
  return error instanceof mongoose.Error.MongooseServerSelectionError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    error instanceof mongoose.mongo.MongoNetworkError;
}

export async function connectDatabase() {
  const maxAttempts = 4;
  for (let attempt = 1; ; attempt++) {
    try {
      return await mongoose.connect(env.mongoUri, {
        serverSelectionTimeoutMS: 5000,
        heartbeatFrequencyMS: 2000,
      });
    } catch (error) {
      if (!isDatabaseUnavailable(error) || attempt >= maxAttempts) throw error;
      console.warn(`MongoDB temporarily unavailable. Retrying connection (${attempt}/${maxAttempts - 1}).`);
      await delay(attempt * 1000);
    }
  }
}
