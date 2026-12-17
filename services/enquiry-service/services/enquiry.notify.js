import { communicationServiceClient } from "../config/internalClients.js"

// Who is told when someone fills in an enquiry form: ENQUIRY_NOTIFY_EMAILS (comma separated). Set it to an empty value to switch it off.
const DEFAULT_RECIPIENTS = "vinitvyaduvanshi@gmail.com"
const recipients = () => String(process.env.ENQUIRY_NOTIFY_EMAILS ?? DEFAULT_RECIPIENTS).split(",").map((s) => s.trim()).filter(Boolean)

// Security scanners and test runs submit forms with made-up addresses; nobody needs an email for those.
const isTestAddress = (email) => /@example\.(com|org|net)$/i.test(String(email || ""))

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const ADMIN_URL = process.env.ENQUIRY_ADMIN_URL || "https://workmateiq.com/platform/admin/enquiries"
let warned = false

/** Emails the team about a new enquiry. Never throws: a mail problem must not make the visitor's form fail. */
export const notifyNewEnquiry = async (enquiry, ctx) => {
    try {
        const to = recipients()
        if (!to.length || isTestAddress(enquiry.email)) return
        if (!process.env.COMMUNICATION_SERVICE_URL || !process.env.COMMUNICATION_SERVICE_API_KEY) {
            if (!warned) { warned = true; console.warn("[enquiry-service] enquiry emails are off: COMMUNICATION_SERVICE_URL / COMMUNICATION_SERVICE_API_KEY are not set") }
            return
        }
        const kind = { ORGANIZATION: "Company / organization", COLLEGE: "College / institution", CANDIDATE: "Candidate" }[enquiry.type] || "Other"
        const received = new Date(enquiry.createdAt || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })
        const subject = `New enquiry from ${enquiry.name} (${kind})`
        const body = [`New enquiry on WorkmateIQ`, "", `Name: ${enquiry.name}`, `Type: ${kind}`, `Email: ${enquiry.email}`, `Phone: ${enquiry.phone || "-"}`, `Received: ${received} IST`, "", "Message:", enquiry.message, "", `Open it: ${ADMIN_URL}`].join("\n")
        const row = (k, v) => `<tr><td style="padding:6px 14px 6px 0;color:#6b7280;vertical-align:top">${k}</td><td style="padding:6px 0">${v}</td></tr>`
        const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1f1417"><h2 style="margin:0 0 12px">New enquiry on WorkmateIQ</h2><table style="font-size:14px;border-collapse:collapse">${row("Name", esc(enquiry.name))}${row("Type", esc(kind))}${row("Email", `<a href="mailto:${esc(enquiry.email)}">${esc(enquiry.email)}</a>`)}${row("Phone", esc(enquiry.phone || "-"))}${row("Received", `${esc(received)} IST`)}</table><p style="margin:16px 0 6px;color:#6b7280;font-size:13px">Message</p><div style="white-space:pre-wrap;border:1px solid #eee;border-radius:10px;padding:12px 14px;font-size:14px">${esc(enquiry.message)}</div><p style="margin-top:18px"><a href="${esc(ADMIN_URL)}" style="background:#A3123A;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px">Open in admin</a></p></div>`
        await Promise.all(to.map((recipient) => communicationServiceClient.send({ entityType: "ENQUIRY", entityId: String(enquiry._id || enquiry.id), channel: "EMAIL", eventType: "ENQUIRY_RECEIVED", recipient, subject, body, html, metadata: { enquiryId: String(enquiry._id || enquiry.id) } }, ctx).catch((error) => console.error(`[enquiry-service] enquiry email to ${recipient} failed:`, error.message))))
    } catch (error) {
        console.error("[enquiry-service] enquiry notification failed:", error.message)
    }
}
