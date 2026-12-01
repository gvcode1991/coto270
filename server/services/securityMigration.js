import { User } from "../models/User.js";
import { Session } from "../models/Session.js";
import { planificarRoles } from "./roleMigration.js";

export async function migrarSeguridadUsuarios() {
    const coleccion = User.collection;
    const total = await coleccion.countDocuments();
    if (!total) return;

    await coleccion.updateMany(
        { estado: { $exists: false } },
        {
            $set: {
                estado: "aprobado",
                aprobadoEn: new Date()
            }
        }
    );
    await coleccion.updateMany({ activo: { $exists: false } }, { $set: { activo: true } });
    await coleccion.updateMany(
        { apellido: { $exists: false } },
        { $set: { apellido: "Sin especificar" } }
    );
    await coleccion.updateMany(
        { rol: { $exists: false }, role: "admin" },
        { $set: { rol: "admin" } }
    );
    await coleccion.updateMany(
        { rol: { $exists: false } },
        { $set: { rol: "personal_linea" } }
    );

    const usuarios = await coleccion.find({}, { projection: { rol: 1, createdAt: 1, activo: 1, estado: 1, administradorUnico: 1 } }).toArray();
    const plan = planificarRoles(usuarios);
    // Primero se liberan las claves de administradores secundarios, sin borrar cuentas.
    for (const cambio of plan.filter(c => c.rol !== "admin")) {
        await coleccion.updateOne({ _id: cambio.id, rol: cambio.anterior }, { $set: { rol: cambio.rol }, $unset: { administradorUnico: "" } });
    }
    const principal = plan.find(c => c.rol === "admin");
    if (principal) {
        const campos = { rol: "admin", administradorUnico: "principal" };
        if (principal.anterior !== "admin") Object.assign(campos, { estado: "aprobado", activo: true, aprobadoEn: new Date() });
        await coleccion.updateOne({ _id: principal.id, rol: principal.anterior }, { $set: campos });
    }
    const cambiados = plan.filter(c => c.cambiar).map(c => c.id);
    if (cambiados.length) await Session.deleteMany({ usuario: { $in: cambiados } });
    await User.init();
}
