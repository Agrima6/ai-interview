import test, { before, after } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import net from "node:net"

// A follow-up test (the video question owed after a test) is merged into the original test's results. Skipped when mongod is not installed.
const hasMongod = spawnSync("mongod", ["--version"]).status === 0
const opts = { skip: hasMongod ? false : "mongod is not installed" }
let mongo, dbPath, mongoose, models
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

before(async () => {
    if (!hasMongod) return
    dbPath = mkdtempSync(path.join(tmpdir(), "oa-followup-"))
    let port
    for (let attempt = 0; attempt < 6; attempt++) {
        port = await freePort()
        mongo = spawn("mongod", ["--dbpath", dbPath, "--port", String(port), "--bind_ip", "127.0.0.1", "--nounixsocket"], { stdio: "ignore" })
        let exited = false
        mongo.on("exit", () => { exited = true })
        await new Promise((r) => setTimeout(r, 500))
        if (!exited) break
    }
    process.env.MONGODB_URL = `mongodb://127.0.0.1:${port}/oa_followup_test`
    mongoose = (await import("mongoose")).default
    for (let i = 0; i < 60; i++) { try { await mongoose.connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 500 }); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
    models = await import("../models/oa.model.js")
    await models.OaAttempt.init()
})

after(async () => {
    if (!hasMongod) return
    await mongoose?.disconnect()
    await new Promise((resolve) => { if (!mongo || mongo.exitCode !== null) return resolve(); mongo.once("exit", resolve); mongo.kill() })
    rmSync(dbPath, { recursive: true, force: true, maxRetries: 5 })
})

test("video marks of the follow-up test are merged into the original test's score, percent and rank", opts, async () => {
    const { OaAccount, OaAssessment, OaStudent, OaAttempt } = models
    const { results, exportResultsCsv } = await import("../services/oaAssessment.service.js")
    const account = await OaAccount.create({ orgName: "Test Org", email: "o@example.com", passwordHash: "x", name: "O" }).catch(() => null)
    const accountId = account?._id || new mongoose.Types.ObjectId()
    const mcq = { id: "q1", sectionId: "s1", type: "MCQ", text: "2+2?", marks: 8 }
    const video = { id: "q2", sectionId: "s1", type: "VIDEO", text: "Introduce yourself", marks: 2 }
    const original = await OaAssessment.create({ accountId, title: "Main test", status: "PUBLISHED", sections: [{ id: "s1", title: "" }], questions: [mcq, video], settings: { passPercent: 50 } })
    const part = await OaAssessment.create({ accountId, title: "Part 2", status: "PUBLISHED", followUpOf: original._id, sections: [{ id: "s1", title: "" }], questions: [video] })
    const person = async (name, email, mainScore, videoMarks) => {
        const base = { accountId, name, email, emailNormalized: email, codeHash: "h", codeEncrypted: "e" }
        const s1 = await OaStudent.create({ ...base, assessmentId: original._id })
        const s2 = await OaStudent.create({ ...base, assessmentId: part._id })
        const common = { accountId, status: "SUBMITTED", startedAt: new Date(), deadline: new Date(), order: {}, submittedAt: new Date() }
        await OaAttempt.create({ ...common, assessmentId: original._id, studentId: s1._id, score: mainScore, maxScore: 10, percent: mainScore * 10, grades: { q1: { marks: mainScore, auto: true }, q2: { marks: 0, auto: false } } })
        if (videoMarks !== undefined) await OaAttempt.create({ ...common, assessmentId: part._id, studentId: s2._id, score: videoMarks, maxScore: 2, grades: { q2: videoMarks === null ? { marks: null, needsReview: true } : { marks: videoMarks, auto: false } } })
    }
    await person("Asha", "asha@example.com", 4, 2)          // 4 + 2 = 6 of 10
    await person("Bhaskar", "bhaskar@example.com", 5, undefined)   // has not done the video yet
    await person("Chitra", "chitra@example.com", 3, null)    // video sent, not graded yet
    const out = await results(accountId, String(original._id), {})
    const row = (name) => out.items.find((r) => r.name === name)
    assert.equal(row("Asha").score, 6); assert.equal(row("Asha").maxScore, 10); assert.equal(row("Asha").percent, 60)
    assert.equal(row("Asha").testPercent, 40); assert.equal(row("Asha").passed, true); assert.equal(row("Asha").followUp.marks, 2)
    assert.equal(row("Asha").rank, 1)                          // ranked on the merged percent, ahead of Bhaskar (50)
    assert.equal(row("Bhaskar").followUp.marks, null); assert.equal(row("Bhaskar").followUp.status, "NOT_STARTED"); assert.equal(row("Bhaskar").percent, 50)
    assert.equal(row("Chitra").followUp.pending, true); assert.equal(row("Chitra").percent, 30)
    const csv = (await exportResultsCsv(accountId, String(original._id), {})).csv
    assert.match(csv, /Video question marks/)
})
