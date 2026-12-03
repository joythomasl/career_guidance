import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/db.js";

const email = (process.env.ADMIN_BOOTSTRAP_EMAIL || "").trim().toLowerCase();
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD || "";
const requestedUsername = (process.env.ADMIN_BOOTSTRAP_USERNAME || "").trim();

async function main() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new Error("Set a valid ADMIN_BOOTSTRAP_EMAIL in backend/.env");
  if (password.length < 12 || password.length > 128)
    throw new Error("Set an ADMIN_BOOTSTRAP_PASSWORD between 12 and 128 characters");

  const existing = await prisma.user.findUnique({ where: { email } });
  const username = requestedUsername || existing?.username || email.split("@")[0].slice(0, 40);
  if (username.length < 2 || username.length > 40)
    throw new Error("ADMIN_BOOTSTRAP_USERNAME must be between 2 and 40 characters");

  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { role: "ADMIN", password: passwordHash, username } });
    console.log("Existing account promoted to admin and admin password updated.");
  } else {
    await prisma.user.create({ data: { email, password: passwordHash, username, role: "ADMIN" } });
    console.log("Admin account created.");
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Could not create admin account");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
