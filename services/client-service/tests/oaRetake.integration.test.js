import test, { before, after } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import net from "node:net"

// The retake script sets a finished sitting aside by moving its studentId; this checks that the unique (test, student) rule then
// lets the student start a clean attempt while the old sitting is kept. Skipped when mongod is not installed.
const hasMongod = spawnSync("mongod", ["--version"]).status === 0
const opts = { skip: hasMongod ? false : "mongod is not installed" }
let mongo, dbPath, mongoose, models
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

before(async () => {
    if (!hasMongod) return
    dbPath = mkdtempSync(path.join(tmpdir(), "oa-retake-"))
    let port
    for (let attempt = 0; attempt < 6; attempt++) {
        port = await freePort()
        mongo = spawn("mongod", ["--dbpath", dbPath, "--port", String(port), "--bind_ip", "127.0.0.1", "--nounixsocket"], { stdio: "ignore" })
        let exited = false
        mongo.on("exit", () => { exited = true })
        await new Promise((r) => setTimeout(r, 500))
        if (!exited) break
    }
    process.env.MONGODB_URL = `mongodb://127.0.0.1:${port}/oa_retake_test`
    mongoose = (await import("mongoose")).default
    for (let i = 0; i < 60; i++) { try { await mongoose.connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 500 }); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
    models = await import("../models/oa.model.js")
    await models.OaAttempt.init()
})

after(async () => {
    if (!hasMongod) return
    await mongoose?.disconnect()
    mongo?.kill()
    rmSync(dbPath, { recursive: true, force: true })
})

test("a set-aside sitting is kept, and the student can start a fresh attempt", opts, async () => {
    const ids = { accountId: new mongoose.Types.ObjectId(), assessmentId: new mongoose.Types.ObjectId(), studentId: new mongoose.Types.ObjectId() }
    const old = await models.OaAttempt.create({ ...ids, status: "TERMINATED", startedAt: new Date(), deadline: new Date(), order: {}, percent: 56 })
    await assert.rejects(() => models.OaAttempt.create({ ...ids, startedAt: new Date(), deadline: new Date(), order: {} }), (e) => e.code === 11000)   // before: blocked
    await models.OaAttempt.updateOne({ _id: old._id, studentId: ids.studentId }, { $set: { originalStudentId: ids.studentId, studentId: new mongoose.Types.ObjectId(), supersededAt: new Date() } })
    assert.equal(await models.OaAttempt.findOne({ assessmentId: ids.assessmentId, studentId: ids.studentId }), null)   // no longer found for the student
    const fresh = await models.OaAttempt.create({ ...ids, startedAt: new Date(), deadline: new Date(), order: {} })
    assert.equal(fresh.status, "IN_PROGRESS")
    const kept = await models.OaAttempt.findById(old._id)
    assert.equal(kept.percent, 56)                                                     // the old score is still on record
    assert.equal(String(kept.originalStudentId), String(ids.studentId))
})
