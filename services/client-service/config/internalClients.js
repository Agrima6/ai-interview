import { createInternalApiClient } from "../utils/internalApiClient.js"

const client = createInternalApiClient({ serviceName: process.env.SERVICE_NAME })
const ctxHeaders = (ctx) => ({ requestId: ctx?.requestId, correlationId: ctx?.correlationId })

// Same shape as onboarding-service's communicationServiceClient - one
// shared "send" contract, communication-service owns the actual template
// content/rendering/provider dispatch.
export const communicationServiceClient = {
    send: (payload, ctx) =>
        client.post(`${process.env.COMMUNICATION_SERVICE_URL}/internal/v1/communications`, payload, {
            apiKey: process.env.COMMUNICATION_SERVICE_API_KEY,
            // The mail is sent while this call waits (provider + database), so it gets longer than the 5s used for lookups; a call that
            // gives up early leaves us not knowing whether the mail went out.
            timeout: 25000,
            ...ctxHeaders(ctx),
        }),
    // Per-candidate "invite sent / opened" status for a drive's candidate
    // table - see communication-service's Communication.metadata (this
    // service tags every CANDIDATE_INVITE send with {driveId, candidateId}).
    getInviteStatusForDrive: (driveId, eventType, ctx) =>
        client.get(`${process.env.COMMUNICATION_SERVICE_URL}/internal/v1/communications/drive/${driveId}/invite-status`, {
            apiKey: process.env.COMMUNICATION_SERVICE_API_KEY,
            params: { eventType },
            ...ctxHeaders(ctx),
        }),
    // Whether each invitation email went out and was opened, for a set of AI-interview drives and online-test assessments.
    getInviteStatuses: (payload, ctx) =>
        client.post(`${process.env.COMMUNICATION_SERVICE_URL}/internal/v1/communications/invite-statuses`, payload, {
            apiKey: process.env.COMMUNICATION_SERVICE_API_KEY,
            ...ctxHeaders(ctx),
        }),
}

// Creates (or re-links) a candidate's login account after they submit a
// public application - same contract onboarding-service already uses for
// createClientUser, one level down in auth-service.
export const authServiceClient = {
    // A one-time ticket that lets a candidate who just finished the online test continue into the AI interview
    // without signing in again. Auth-service refuses anyone who is not a plain candidate of this organization.
    createCandidateHandoff: (payload, ctx) =>
        client.post(`${process.env.AUTH_SERVICE_URL}/internal/v1/candidate-handoffs`, payload, {
            apiKey: process.env.AUTH_SERVICE_API_KEY,
            ...ctxHeaders(ctx),
        }),
    createCandidateUser: (payload, ctx) =>
        client.post(`${process.env.AUTH_SERVICE_URL}/internal/v1/candidate-users`, payload, {
            apiKey: process.env.AUTH_SERVICE_API_KEY,
            ...ctxHeaders(ctx),
        }),
}
