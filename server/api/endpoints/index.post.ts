import { prisma } from "../../utils/prisma"
import { endpointSchema } from "../../utils/endpointSchema"

export default defineEventHandler(async (event) => {
    const body = await readValidatedBody(
        event,
        endpointSchema.parse
    )

    const endpoint = await prisma.endpoint.create({
        data: body
    })

    setResponseStatus(event, 201)

    return endpoint
})