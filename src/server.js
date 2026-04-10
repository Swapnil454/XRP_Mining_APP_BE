import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

mongoose
.connect(process.env.MONGO_URI)
.then(() => console.log("MongoDB Connected"))
.catch((err) => console.log("DB Error:", err));

app.get("/", (req, res) => {
res.send("API is running...");
});

app.get("/api/test", (req, res) => {
res.json({
message: "Backend working successfully!",
});
});

app.listen(PORT, () => {
console.log(`Server running on port ${PORT}`);
});
