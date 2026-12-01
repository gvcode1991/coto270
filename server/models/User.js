import mongoose from "mongoose";
import { ROLES } from "../../src/lib/roles.js";

const userSchema = new mongoose.Schema(
    {
        nombre: { type: String, required: true, trim: true, maxlength: 80 },
        apellido: { type: String, required: true, trim: true, maxlength: 80 },
        email: { type: String, required: true, trim: true, lowercase: true, unique: true },
        legajo: { type: String, default: "", trim: true, maxlength: 20 },
        empresa: { type: String, default: "", trim: true, maxlength: 120 },
        sucursal: { type: String, default: "", trim: true, maxlength: 80 },
        sector: { type: String, default: "", trim: true, maxlength: 80 },
        passwordHash: { type: String, required: true },
        passwordSalt: { type: String, default: "" },
        recoveryCodeHash: { type: String, default: "" },
        rol: {
            type: String,
            enum: ROLES,
            default: "personal_linea",
            index: true
        },
        estado: {
            type: String,
            enum: ["pendiente", "aprobado", "rechazado"],
            default: "pendiente",
            index: true
        },
        activo: { type: Boolean, default: true },
        aprobadoPor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        aprobadoEn: { type: Date, default: null },
        ultimoAcceso: { type: Date, default: null },
        administradorUnico: { type: String, select: false }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

userSchema.index({ administradorUnico: 1 }, { unique: true, sparse: true, name: "administrador_unico" });
userSchema.pre("validate", function () { this.administradorUnico = this.rol === "admin" ? "principal" : undefined; });
export const User = mongoose.model("User", userSchema);
