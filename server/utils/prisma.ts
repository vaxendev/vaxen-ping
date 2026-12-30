import { PrismaClient } from "../generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClient | undefined
}

// Per process, so a separate worker has its own
const DATABASE_POOL_SIZE = 20

const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: DATABASE_POOL_SIZE
})

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
    adapter
})

if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma
}