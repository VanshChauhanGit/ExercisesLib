import mongoose from "mongoose";

let isConnected = false;

export default async function connectDB({ timeoutMs = 2500 } = {}) {
  if (isConnected || mongoose.connection.readyState === 1) {
    isConnected = true;
    return true;
  }

  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/exerciseslib";
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: timeoutMs,
    connectTimeoutMS: timeoutMs,
  });
  isConnected = true;
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  return true;
}
