export const getRequestError = (error: unknown) => {
    const { statusCode, data } = error as {
        statusCode?: number
        data?: { statusMessage?: string }
    }

    return {
        statusCode,
        message: data?.statusMessage || 'Something went wrong. Please try again.'
    }
}
