// The Node client has no way to close a Database or a Connection.
import { Database, Connection } from "@relate/relate";
const db = Database.open(":memory:");
const c = db.connect();
console.log("Database#close:", typeof db.close, "· Connection#close:", typeof c.close);
console.log("Database methods:", Object.getOwnPropertyNames(Object.getPrototypeOf(db)).join(", "));
