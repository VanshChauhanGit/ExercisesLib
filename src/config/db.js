import mongoose from "mongoose";

let isConnected = false;

export default async function connectDB() {
  if (isConnected || mongoose.connection.readyState === 1) {
    isConnected = true;
    return;
  }

  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/exerciselib";
  await mongoose.connect(uri);
  isConnected = true;
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
}
