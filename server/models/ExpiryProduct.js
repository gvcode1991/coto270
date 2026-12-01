import mongoose from "mongoose";

const schema = new mongoose.Schema({
    PLU: { type: String, required: true },
    Producto: { type: String, required: true },
    DTO: { type: String, enum: ["25"], default: "25", required: true },
    fechaVencimiento: { type: String, default: "" },
    revision: { type: Number, default: 0 },
    actualizadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true, versionKey: false });
schema.index({ DTO: 1, PLU: 1 }, { unique: true });
schema.index({ DTO: 1, fechaVencimiento: 1 });
export const ExpiryProduct = mongoose.model("ExpiryProduct", schema);
