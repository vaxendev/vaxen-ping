// Both depend on the loaded data and not on the request status, because every
// poll sets the status back to pending
export const isEndpointLimitReached = (endpoints: unknown[] | undefined, limit: number) =>
    endpoints !== undefined && endpoints.length >= limit

export const canAddEndpoint = (endpoints: unknown[] | undefined, limit: number) =>
    endpoints !== undefined && endpoints.length < limit
