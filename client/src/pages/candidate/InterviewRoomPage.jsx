import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import AravTile from '../../components/candidate/AravTile'
import ConfirmModal from '../../components/ui/ConfirmModal'
import { useParams, useNavigate } from 'react-router-dom'
import { Room, RoomEvent, Track } from 'livekit-client'
import {
    Maximize, AlertTriangle, ShieldAlert, Bot, Loader2, Mic, MicOff, Video, VideoOff,
    LogOut, Clock, Sparkles, Lightbulb, CheckCircle2, Circle, ScreenShare, ScreenShareOff,
    MessageSquare, Subtitles, Volume2, ShieldCheck, Copy, RefreshCw, User, Check,
    AlertCircle, ArrowRight, Send, MoreHorizontal, Wifi, Languages
} from 'lucide-react'
import { INTERVIEW_LANGUAGES } from '../../constants/interviewLanguages'

// The interview is a conversation, not a video call: the interviewer never looks at the video, and the screen share is only
// kept for proctoring snapshots. Sending and decoding full-size, full-rate video made the page (and the recording) lag, so the
// camera is published at a modest size with a single layer, and the shared screen is captured at a low frame rate.
const SCREEN_CAPTURE_VIDEO = { displaySurface: 'monitor', frameRate: { ideal: 5, max: 8 }, width: { max: 1280 }, height: { max: 720 } }
const ROOM_OPTIONS = {
    // The browser's own noise filtering stays on, so fans, keyboards and street sounds never reach the interviewer.
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    videoCaptureDefaults: { resolution: { width: 640, height: 360, frameRate: 20 } },
    publishDefaults: { simulcast: false, videoEncoding: { maxBitrate: 500_000, maxFramerate: 20 } },
    adaptiveStream: true,
    dynacast: true,
}
import { Card } from '../../components/ui'
import { reportInterviewViolation, completeInterview, startAgentInterview, completeAgentInterview, uploadRecordingChunk, finalizeInterviewRecording, getMyInterviews, getInterviewLanguages } from '../../api/organization/organizationApi'
import {
    STATUS, FULL_REQUIREMENTS, WRONG_SURFACE_COPY, normalizeRequirements, classifyMediaError, isTrackLive, verifyStream, readiness, describeMissing,
} from '../../utils/mediaPermissions'
import { ChunkedRecorder, createRecordingMixer } from '../../utils/chunkedRecorder'
import logo from '../../assets/logo.webp'

const MAX_VIOLATIONS = 3
const BLUR_GRACE_MS = 45000        // after the interview starts, prompts and pickers may still be settling
const BLUR_RECHECK_MS = 1500       // a window that regains focus within this time was only interrupted, not left
// Only a short utterance that is *just* the command counts, so "...before the end interview..." in an answer never ends it.
const END_COMMAND = /^(please\s+)?(end|finish|stop|terminate)\s+(the\s+|this\s+|my\s+)?interview(\s+now|\s+please)?[.!]?$/i
const isEndCommand = (text) => END_COMMAND.test(String(text || '').trim())
const IDLE_PERM = { status: STATUS.IDLE, message: '', recovery: '' }
// The scripted local demo interview (no real interviewer) exists for offline demos only: VITE_ALLOW_DEMO_INTERVIEW=true.
const ALLOW_DEMO_INTERVIEW = String(import.meta.env?.VITE_ALLOW_DEMO_INTERVIEW || '').toLowerCase() === 'true'

const formatElapsed = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = Math.floor(seconds % 60).toString().padStart(2, '0')
    return `${m}:${s}`
}

function InterviewRoomPage() {
    const { driveId, roundNumber } = useParams()
    const navigate = useNavigate()

    // Session State
    const [started, setStarted] = useState(false)
    const cameraTrackRef = useRef(null)                                    // the published camera track, kept so the picture can be re-attached
    const [availableLanguages, setAvailableLanguages] = useState(null)     // null until known: then only languages the voice can speak
    const [orgBrand, setOrgBrand] = useState(null)                      // the organization running this interview: { name, logoUrl }
    const [languagePolicy, setLanguagePolicy] = useState(null)         // what HR allows: { defaultLanguage, allowed, allowSwitch }
    const [interviewLanguage, setInterviewLanguage] = useState('en')     // chosen on the join screen; the candidate can still ask the interviewer to switch
    const [violationCount, setViolationCount] = useState(0)
    const [violationMessage, setViolationMessage] = useState('')
    const [terminated, setTerminated] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [connectState, setConnectState] = useState('connecting') // connecting | connected | agent-joining | failed
    const [connectError, setConnectError] = useState('')
    // Non-fatal problems shown to the candidate instead of failing silently:
    const [audioBlocked, setAudioBlocked] = useState(false)   // the browser is blocking the interviewer's audio
    const [deviceWarning, setDeviceWarning] = useState('')     // microphone / camera could not be turned on
    const [agentSpeaking, setAgentSpeaking] = useState(false)
    const [aiThinking, setAiThinking] = useState(false)   // the candidate just finished and the interviewer has not started answering yet
    const [micOn, setMicOn] = useState(true)
    const [cameraOn, setCameraOn] = useState(true)
    const [screenShareOn, setScreenShareOn] = useState(false)
    const [questions, setQuestions] = useState([])
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
    const [candidateAnswer, setCandidateAnswer] = useState('')
    const [isAIEvaluating, setIsAIEvaluating] = useState(false)
    const [notes, setNotes] = useState('')
    const [elapsedSeconds, setElapsedSeconds] = useState(0)
    const [showCaptions, setShowCaptions] = useState(true)
    const [recordingState, setRecordingState] = useState('idle')   // idle | recording | error
    const [uploadProgress, setUploadProgress] = useState({ pending: 0, captured: 0 })   // slices still to upload (shown while finishing)
    const [networkIssue, setNetworkIssue] = useState(false)         // the live connection dropped and is being restored
    const [endConfirmOpen, setEndConfirmOpen] = useState(false)
    const [controlsOpen, setControlsOpen] = useState(false)         // compact mic / camera / CC controls (hover or tap)
    const [moreOpen, setMoreOpen] = useState(false)
    const [longThink, setLongThink] = useState(false)
    const [agentProgress, setAgentProgress] = useState(null)        // {question_id, question_index, total, phase} from the interviewer
    const qStartRef = useRef(0)                                     // elapsed-seconds value when the current question began
    const qLogRef = useRef([])                                      // [{questionId, startedAt, endedAt, duration}] per finished question

    // Live Transcripts
    const [transcripts, setTranscripts] = useState([])
    const transcriptEndRef = useRef(null)
    const recognitionRef = useRef(null)

    // Pre-Interview Readiness State
    const [previewStream, setPreviewStream] = useState(null)
    // What this interview needs comes from its configuration (only that is ever requested). Until it loads we
    // ask for everything: failing closed keeps the proctoring guarantee.
    const [required, setRequired] = useState(FULL_REQUIREMENTS)
    const [requirementsLoaded, setRequirementsLoaded] = useState(false)
    // "Ready" = a LIVE stream is being held. The browser's "granted" state alone is never treated as proof.
    const [perm, setPerm] = useState({ camera: IDLE_PERM, microphone: IDLE_PERM, screen: IDLE_PERM })
    const cameraReady = perm.camera.status === STATUS.READY
    const micReady = perm.microphone.status === STATUS.READY
    const [screenLost, setScreenLost] = useState(false)   // screen sharing stopped while the interview is running
    const [audioLevel, setAudioLevel] = useState(0)
    const [hardwareChecking, setHardwareChecking] = useState(false)
    const [hardwareError, setHardwareError] = useState('')

    // Refs
    const previewVideoRef = useRef(null)
    // The live test stream lives in a ref as well as state: the check function must NOT depend on the
    // state value it sets, or every successful start re-created the function, re-ran the mount effect,
    // stopped the camera and started it again in a loop (the "camera keeps crashing" symptom).
    const previewStreamRef = useRef(null)
    const screenStreamRef = useRef(null)          // the approved screen share, reused by the interview (never re-prompted)
    const requiredRef = useRef(FULL_REQUIREMENTS) // latest requirements, readable from callbacks without stale closures
    const permAttemptedRef = useRef(false)        // one automatic permission attempt per page load
    const screenLostHandlerRef = useRef(null)     // set while the interview is running
    const audioContextRef = useRef(null)
    const analyserRef = useRef(null)
    const animFrameRef = useRef(null)

    const videoRef = useRef(null)
    const screenVideoRef = useRef(null)
    const agentAudioRef = useRef(null)
    const roomRef = useRef(null)
    const localStreamRef = useRef(null)
    const agentSpeakingRef = useRef(false)
    const fullscreenEnteredRef = useRef(false)
    const violationCooldownRef = useRef(false)
    const terminatedRef = useRef(false)
    const pickerOpenRef = useRef(false)                 // a browser permission prompt or the screen picker is open: the window loses focus, the candidate did not leave
    const endingRef = useRef(false)                     // the one-way switch behind endInterview(): set once, never cleared
    const endReasonRef = useRef('')
    const endStepsRef = useRef({ recording: false, agent: false, submit: false })   // completed steps, so a retry never repeats them
    const agentGoneTimerRef = useRef(null)
    const [endState, setEndState] = useState('idle')   // idle | ending | submitted | failed
    const [endError, setEndError] = useState('')
    const [timeLimitSeconds, setTimeLimitSeconds] = useState(0)   // whole-interview limit, when the backend provides one
    const chunkRecorderRef = useRef(null)
    const recordingMixerRef = useRef(null)
    const connectingRef = useRef(false)

    // -------------------------------------------------------------
    // PRE-INTERVIEW HARDWARE INITIALIZATION & VERIFICATION GATE
    // -------------------------------------------------------------
    const setPermStatus = useCallback(
        (kind, status, message = '', recovery = '') => setPerm((prev) => ({ ...prev, [kind]: { status, message, recovery } })),
        [],
    )

    useEffect(() => {
        let cancelled = false
        getInterviewLanguages()
            .then((data) => {
                if (cancelled || !Array.isArray(data?.languages) || !data.languages.length) return
                setAvailableLanguages(data.languages)
                setInterviewLanguage((current) => (data.languages.includes(current) ? current : (data.languages.includes('hinglish') ? 'hinglish' : data.languages[0])))
            })
            .catch(() => { /* unknown: offer everything, the interviewer falls back safely */ })
        return () => { cancelled = true }
    }, [])

    // Loads what this interview requires from its own configuration.
    useEffect(() => {
        let cancelled = false
        getMyInterviews()
            .then((list) => {
                if (cancelled) return
                const item = (list || []).find((i) => String(i.driveId) === String(driveId) && Number(i.roundNumber) === Number(roundNumber))
                const next = normalizeRequirements(item?.requiredPermissions)
                requiredRef.current = next
                setRequired(next)
                setOrgBrand(item?.brand || null)
                const policy = item?.languagePolicy || null
                setLanguagePolicy(policy)
                const permitted = (code) => !policy?.allowed?.length || policy.allowed.includes(code)
                // HR's default, unless the candidate already chose a language that HR allows.
                if (item?.preferredLanguage && item.preferredLanguage !== 'en' && permitted(item.preferredLanguage)) setInterviewLanguage(item.preferredLanguage)
                else if (policy?.defaultLanguage) setInterviewLanguage(policy.defaultLanguage)
            })
            .catch(() => { /* unreadable configuration: stay fail-closed (everything required) */ })
            .finally(() => { if (!cancelled) setRequirementsLoaded(true) })
        return () => { cancelled = true }
    }, [driveId, roundNumber])

    // Camera + microphone: ONE request that asks only for what is required. Retried only by an explicit click.
    const startHardwareCheck = useCallback(async () => {
        setHardwareChecking(true)
        setHardwareError('')
        const want = requiredRef.current
        try {
            // Stop any previous test stream / meter before opening a new one
            if (previewStreamRef.current) {
                previewStreamRef.current.getTracks().forEach((t) => t.stop())
                previewStreamRef.current = null
            }
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
            analyserRef.current = null
            if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
                await audioContextRef.current.close().catch(() => {})
            }

            if (want.camera) setPermStatus('camera', STATUS.REQUESTING)
            setPermStatus('microphone', STATUS.REQUESTING)

            // Modest video settings: 1280x720 fails or stutters on a busy machine or when another app
            // (Meet/Zoom) already holds the camera.
            const video = want.camera ? { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } : false
            const audio = { echoCancellation: true, noiseSuppression: true }
            let stream = null
            const errors = {}
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video, audio })
            } catch (err) {
                const denied = ['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(err?.name)
                if (want.camera && !denied) {
                    // The camera failed (missing or busy) but the microphone may be fine: keep the microphone
                    // usable and report exactly which device has the problem.
                    errors.camera = err
                    try { stream = await navigator.mediaDevices.getUserMedia({ audio }) } catch (audioErr) { errors.microphone = audioErr }
                } else {
                    if (want.camera) errors.camera = err
                    errors.microphone = err
                }
            }

            previewStreamRef.current = stream
            setPreviewStream(stream)
            if (stream && previewVideoRef.current) {
                previewVideoRef.current.srcObject = stream
                previewVideoRef.current.play?.().catch(() => {})
            }

            // Every required device is verified against the stream itself, and watched for the stream stopping.
            const firstProblem = []
            const settle = (kind, tracks) => {
                if (errors[kind]) {
                    const c = classifyMediaError(kind, errors[kind])
                    setPermStatus(kind, c.status, c.message, c.recovery)
                    firstProblem.push(`${c.message} ${c.recovery}`)
                    return
                }
                const check = verifyStream(kind, stream)
                if (!check.ok) {
                    setPermStatus(kind, STATUS.ENDED, `Your ${kind} is not active.`, 'Click Retry to start it again.')
                    return
                }
                setPermStatus(kind, STATUS.READY)
                tracks.forEach((track) => track.addEventListener('ended', () => setPermStatus(
                    kind, STATUS.ENDED, `Your ${kind} stopped.`,
                    'Reconnect it, or close other apps using it (for example Google Meet), then click Retry.')))
            }
            if (want.camera) settle('camera', stream?.getVideoTracks() || [])
            settle('microphone', stream?.getAudioTracks() || [])
            if (firstProblem.length) setHardwareError(firstProblem[0])

            // Audio level meter (purely informational - readiness never waits for the candidate to speak)
            if (stream?.getAudioTracks().length) {
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext
                    const audioCtx = new AudioCtx()
                    audioContextRef.current = audioCtx
                    // Chrome starts an AudioContext "suspended" until resumed, which left the meter at zero.
                    if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {})
                    const analyser = audioCtx.createAnalyser()
                    analyser.fftSize = 256
                    analyserRef.current = analyser
                    audioCtx.createMediaStreamSource(stream).connect(analyser)

                    const bufferLength = analyser.frequencyBinCount
                    const dataArray = new Uint8Array(bufferLength)
                    const updateLevel = () => {
                        if (!analyserRef.current) return
                        analyserRef.current.getByteFrequencyData(dataArray)
                        let sum = 0
                        for (let i = 0; i < bufferLength; i++) sum += dataArray[i]
                        setAudioLevel(Math.min(Math.round((sum / bufferLength / 128) * 100), 100))
                        animFrameRef.current = requestAnimationFrame(updateLevel)
                    }
                    updateLevel()
                } catch (audioErr) {
                    console.warn('Audio level meter unavailable:', audioErr)
                }
            }
        } finally {
            setHardwareChecking(false)
        }
    }, [setPermStatus])

    // ONE automatic attempt, and only once the interview's requirements are known - so a voice-only interview
    // never prompts for a camera. Every later attempt is an explicit click (no prompt loops).
    useEffect(() => {
        if (started || !requirementsLoaded || permAttemptedRef.current) return
        permAttemptedRef.current = true
        startHardwareCheck()
    }, [started, requirementsLoaded, startHardwareCheck])

    useEffect(() => () => {
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close().catch(() => {})
        }
    }, [started])

    // If the candidate fixes a blocked permission in the browser settings, pick that up once - without prompting.
    useEffect(() => {
        if (started || !requirementsLoaded || !navigator.permissions?.query) return undefined
        let cancelled = false
        const watchers = []
        const watch = async (name) => {
            try {
                const status = await navigator.permissions.query({ name })
                if (cancelled) return
                status.onchange = () => { if (status.state === 'granted') startHardwareCheck() }
                watchers.push(status)
            } catch { /* this browser doesn't expose this permission */ }
        }
        watch('microphone')
        if (required.camera) watch('camera')
        return () => { cancelled = true; watchers.forEach((w) => { w.onchange = null }) }
    }, [started, requirementsLoaded, required.camera, startHardwareCheck])

    // Bind preview stream whenever video element mounts
    useEffect(() => {
        if (!started && previewVideoRef.current && previewStream) {
            previewVideoRef.current.srcObject = previewStream
        }
    }, [started, previewStream])

    // Screen sharing needs a fresh click (getDisplayMedia can't ride on an earlier grant), so it is always explicit.
    // The approved stream is KEPT and reused by the interview - starting the interview never asks again.
    const onScreenTrackEnded = useCallback((stream) => {
        if (screenStreamRef.current !== stream) return          // superseded by a newer share
        screenStreamRef.current = null
        setPermStatus('screen', STATUS.ENDED, 'Screen sharing stopped.', 'Click "Share again" to share your entire screen.')
        screenLostHandlerRef.current?.()
    }, [setPermStatus])

    // The screen picker takes focus from the page; the flag keeps that from being counted as leaving (it clears a moment after the picker closes).
    const askForScreen = async () => {
        pickerOpenRef.current = true
        try { return await navigator.mediaDevices.getDisplayMedia({ video: SCREEN_CAPTURE_VIDEO, audio: false }) } finally { setTimeout(() => { pickerOpenRef.current = false }, 2500) }
    }

    const requestScreenPermission = useCallback(async () => {
        setPermStatus('screen', STATUS.REQUESTING)
        try {
            const stream = await askForScreen()
            const check = verifyStream('screen', stream)
            if (!check.ok) {
                stream.getTracks().forEach((t) => t.stop())
                if (check.status === STATUS.WRONG_SURFACE) {
                    setPermStatus('screen', STATUS.WRONG_SURFACE, WRONG_SURFACE_COPY.message, WRONG_SURFACE_COPY.recovery)
                } else {
                    setPermStatus('screen', STATUS.ENDED, 'Screen sharing stopped before it could be verified.', 'Click "Share screen" and try again.')
                }
                return
            }
            screenStreamRef.current?.getTracks().forEach((t) => t.stop())
            screenStreamRef.current = stream
            stream.getVideoTracks()[0].addEventListener('ended', () => onScreenTrackEnded(stream))
            setPermStatus('screen', STATUS.READY)
        } catch (err) {
            const c = classifyMediaError('screen', err)
            setPermStatus('screen', c.status, c.message, c.recovery)
        }
    }, [setPermStatus, onScreenTrackEnded])

    // Auto-scroll transcript feed
    useEffect(() => {
        transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, [transcripts])

    // -------------------------------------------------------------
    // PROCTORING & RECORDING CAPABILITIES
    // -------------------------------------------------------------
    // Recording is uploaded in chunks while the interview runs (see utils/chunkedRecorder.js), so an interrupted
    // session keeps everything captured so far. `recordingState`: idle | recording | slow (chunks are queueing
    // because the connection is poor) | error (the browser could not record).
    const startRecording = (stream, { hasVideo = true } = {}) => {
        if (chunkRecorderRef.current) return                   // already recording this session
        const recorder = new ChunkedRecorder({
            stream,
            hasVideo,
            uploadChunk: (chunk) => uploadRecordingChunk(driveId, roundNumber, chunk),
            finalize: (payload) => finalizeInterviewRecording(driveId, roundNumber, payload),
            onState: ({ status, pending, captured }) => {
                setRecordingState(status === 'recording' ? 'recording' : status === 'degraded' ? 'slow' : status === 'error' ? 'error' : 'idle')
                setUploadProgress({ pending: Math.max(pending || 0, 0), captured: captured || 0 })
            },
        })
        if (!recorder.start()) {
            console.error('Recording could not start in this browser.')
            return
        }
        chunkRecorderRef.current = recorder
    }

    // Camera picture + a single audio track mixing the candidate's microphone and the interviewer's voice, so the
    // saved recording contains the whole conversation (the camera track alone carries no sound).
    const startRoomRecording = (room, cameraTrack) => {
        if (chunkRecorderRef.current || !cameraTrack) return
        const mixer = createRecordingMixer(cameraTrack)
        recordingMixerRef.current = mixer
        const micTrack = [...room.localParticipant.audioTrackPublications.values()][0]?.track?.mediaStreamTrack
        mixer.addAudioTrack(micTrack)
        room.remoteParticipants.forEach((participant) => {
            participant.audioTrackPublications.forEach((pub) => mixer.addAudioTrack(pub.track?.mediaStreamTrack))
        })
        startRecording(mixer.stream)
    }

    // Finish the capture and let the server confirm what it stored. Resolves with the server's verdict
    // (COMPLETED / INCOMPLETE / FAILED), or PENDING when the server could not be reached in time.
    const stopAndUploadRecording = async () => {
        const recorder = chunkRecorderRef.current
        if (!recorder) return null
        const result = await recorder.stop('ENDED')
        recordingMixerRef.current?.close()
        if (result?.status && !['COMPLETED', 'NONE'].includes(result.status)) console.warn('Recording finalized as', result.status, result.reason || '')
        return result
    }

    const captureFrame = (video) => {
        try {
            if (!video || video.videoWidth === 0) return null
            const canvas = document.createElement('canvas')
            canvas.width = 320
            canvas.height = (video.videoHeight / video.videoWidth) * 320
            canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
            return canvas.toDataURL('image/jpeg', 0.5)
        } catch {
            return null
        }
    }

    const registerViolation = useCallback(
        (reason) => {
            if (violationCooldownRef.current || terminatedRef.current) return
            violationCooldownRef.current = true
            setTimeout(() => {
                violationCooldownRef.current = false
            }, 1500)

            const snapshot = captureFrame(videoRef.current)
            const screenSnapshot = captureFrame(screenVideoRef.current)
            reportInterviewViolation(driveId, roundNumber, reason, snapshot, screenSnapshot).catch(() => {})

            setViolationCount((prev) => {
                const next = prev + 1
                if (next >= MAX_VIOLATIONS) {
                    terminatedRef.current = true
                    setViolationMessage(`${reason}. That was your final warning - ending the interview now.`)
                    setTerminated(true)
                } else {
                    setViolationMessage(`Warning ${next}/${MAX_VIOLATIONS}: ${reason}. One more and the interview will end automatically.`)
                }
                return next
            })
        },
        [driveId, roundNumber]
    )

    // -------------------------------------------------------------
    // LIVEKIT CONNECTION & REAL-TIME TRANSCRIPT LISTENER
    // -------------------------------------------------------------
    const connectToAgent = async () => {
        if (connectingRef.current) return
        connectingRef.current = true
        setConnectState('connecting')
        setConnectError('')
        try {
            const session = await startAgentInterview(driveId, roundNumber, interviewLanguage)
            const isRealLiveKit = Boolean(session?.url && session?.token && !session?.isMock && !session?.url?.includes('demo.livekit.cloud'))
            let questionsList = session?.questions || []
            // Invented placeholder questions are only for the offline DEMO mode. In a real interview they would be
            // shown to the candidate but never actually asked by the interviewer.
            if (!questionsList.length && !isRealLiveKit) {
                questionsList = [
                    { id: 'q1', question_text: 'Tell me about yourself, your technical stack, and your key recent projects.', difficulty: 'easy' },
                    { id: 'q2', question_text: 'How do you design scalable web applications and manage component state effectively?', difficulty: 'medium' },
                    { id: 'q3', question_text: 'Explain how you handle asynchronous operations, error handling, and performance optimization.', difficulty: 'medium' },
                    { id: 'q4', question_text: 'Describe a challenging bug or architectural problem you encountered and how you debugged and solved it.', difficulty: 'hard' },
                    { id: 'q5', question_text: 'What are your primary goals for personal and technical growth over the next 2-3 years?', difficulty: 'easy' },
                ]
            }
            setQuestions(questionsList)
            setTimeLimitSeconds(Number(session?.time_limit_seconds ?? session?.duration_seconds) || 0)

            // A real interview must never silently turn into the scripted local demo (fake greeting, invented
            // questions, no interviewer) just because the room details are missing. Demo mode is opt-in.
            if (!isRealLiveKit && !ALLOW_DEMO_INTERVIEW) {
                throw new Error('The AI interviewer could not be set up for this interview. Please try again in a moment.')
            }

            if (!isRealLiveKit) {
                // Local Interactive AI Mode
                try {
                    const localStream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } },
                        audio: true,
                    })
                    localStreamRef.current = localStream
                    if (videoRef.current) {
                        videoRef.current.srcObject = localStream
                        videoRef.current.play?.().catch(() => {})
                        startRecording(localStream)
                    }
                } catch (camErr) {
                    console.warn('Local media stream initialized with existing preview:', camErr)
                }

                setConnectState('connected')
                const firstQ = questionsList[0]?.question_text || 'Please introduce yourself and your technical background.'
                setTranscripts([
                    {
                        id: `greeting-${Date.now()}`,
                        sender: 'agent',
                        text: `Welcome to your AI Demo Technical Interview! I am your AI interviewer. Let's begin with question 1: ${firstQ}`,
                        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    },
                ])

                speakText(`Welcome to your AI Technical Interview! Let's begin: ${firstQ}`)
                return
            }

            try {
                const room = new Room(ROOM_OPTIONS)
                roomRef.current = room

                // Audio track subscription from AI interviewer
                room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
                    if (participant.identity.startsWith('candidate-')) return
                    if (track.kind === Track.Kind.Audio) {
                        recordingMixerRef.current?.addAudioTrack(track.mediaStreamTrack)
                        // Use the page's audio element when it exists; otherwise a hidden one, so the
                        // interviewer is never silent just because the element had not rendered yet.
                        if (agentAudioRef.current) {
                            track.attach(agentAudioRef.current)
                        } else {
                            const el = track.attach()
                            el.style.display = 'none'
                            document.body.appendChild(el)
                        }
                    }
                })
                room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach())
                // Browsers can block audio until the candidate interacts; say so instead of staying silent.
                room.on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio))

                room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
                    setAgentSpeaking(speakers.some((p) => !p.identity.startsWith('candidate-')))
                })

                room.on(RoomEvent.ParticipantConnected, (p) => {
                    setConnectState('connected')
                    if (!String(p?.identity || '').startsWith('candidate-')) clearTimeout(agentGoneTimerRef.current)
                })
                // The interviewer leaving for good ends the interview. A short grace period lets a brief reconnect
                // (the agent rejoining) pass without ending anything.
                room.on(RoomEvent.ParticipantDisconnected, (p) => {
                    if (endingRef.current || String(p?.identity || '').startsWith('candidate-')) return
                    clearTimeout(agentGoneTimerRef.current)
                    agentGoneTimerRef.current = setTimeout(() => {
                        if (room.state === 'connected' && room.remoteParticipants.size === 0) endInterview('agent_disconnected')
                    }, 8000)
                })
                room.on(RoomEvent.Reconnecting, () => setNetworkIssue(true))
                room.on(RoomEvent.Reconnected, () => setNetworkIssue(false))

                room.on(RoomEvent.Disconnected, () => {
                    if (!terminatedRef.current) setConnectError('Connection to the interview room was lost.')
                })

                // Real-Time Transcript Receiver over Data Channel
                room.on(RoomEvent.DataReceived, (payload, participant, kind, topic) => {
                    if (topic === 'interview_end') { endInterview('agent_ended'); return }
                    if (endingRef.current) return      // nothing the room says matters once the interview is ending
                    if (topic === 'progress') {
                        try { setAgentProgress(JSON.parse(new TextDecoder().decode(payload))) } catch { /* ignore a malformed packet */ }
                        return
                    }
                    if (topic === 'transcript') {
                        try {
                            const decoded = new TextDecoder().decode(payload)
                            const data = JSON.parse(decoded)
                            if (data.text && data.sender !== 'agent' && isEndCommand(data.text)) {
                                endInterview('user_voice_command')
                                return
                            }
                            if (data.text) {
                                setTranscripts((prev) => {
                                    const last = prev[prev.length - 1]
                                    if (last && last.text === data.text && last.sender === data.sender) {
                                        return prev
                                    }
                                    return [
                                        ...prev,
                                        {
                                            id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                                            sender: data.sender || 'agent',
                                            text: data.text,
                                            time: data.timestamp
                                                ? new Date(data.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                                : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                        },
                                    ]
                                })
                            }
                        } catch (err) {
                            console.error('Failed to parse incoming transcript packet:', err)
                        }
                    }
                })

                await room.connect(session.url, session.token)
                setDeviceWarning('')
                // Microphone FIRST: without it the interviewer cannot hear the candidate. A camera problem
                // (for example another app holding it) must neither stop the interview nor skip the mic.
                try {
                    await room.localParticipant.setMicrophoneEnabled(true)
                } catch (micErr) {
                    setDeviceWarning(`Your microphone could not be turned on (${micErr?.name || 'error'}), so the interviewer cannot hear you. Check the browser permission and close any other app using it.`)
                }
                try {
                    await room.localParticipant.setCameraEnabled(true)
                } catch (camErr) {
                    setDeviceWarning((prev) => prev || `Your camera could not be turned on (${camErr?.name || 'error'}). Close any other app using it (for example Google Meet).`)
                }

                const camPub = [...room.localParticipant.videoTrackPublications.values()][0]
                if (camPub?.track && videoRef.current) {
                    cameraTrackRef.current = camPub.track
                    camPub.track.attach(videoRef.current)
                    startRoomRecording(room, camPub.track.mediaStreamTrack)
                }

                // Screen: reuse the share the candidate ALREADY approved on the readiness screen. Asking again would
                // show a second browser prompt, which can also fail because the click that allowed it has expired.
                if (requiredRef.current.screen) {
                    const shared = screenStreamRef.current?.getVideoTracks().find(isTrackLive)
                    if (shared) {
                        try {
                            await room.localParticipant.publishTrack(shared, { source: Track.Source.ScreenShare, name: 'screen', simulcast: false, videoEncoding: { maxBitrate: 400_000, maxFramerate: 5 } })
                            if (screenVideoRef.current) {
                                screenVideoRef.current.srcObject = new MediaStream([shared])
                                screenVideoRef.current.play?.().catch(() => {})
                            }
                            setScreenShareOn(true)
                        } catch (err) {
                            console.warn('Could not publish the screen share:', err?.message)
                            setScreenShareOn(false)
                            setScreenLost(true)
                        }
                    } else {
                        setScreenLost(true)            // no live share: the candidate must share again (needs a click)
                    }
                }

                setConnectState('connected')
            } catch (livekitErr) {
                // Never pretend to be connected: a failed join used to look like a working room with no
                // interviewer and no error. Leave the room and let the outer handler show a Retry.
                roomRef.current?.disconnect?.()
                throw new Error(`Could not join the interview room: ${livekitErr?.message || 'connection failed'}. Please try again.`)
            }
        } catch (err) {
            setConnectState('failed')
            setConnectError(err.message || 'Could not connect to the interview room.')
            connectingRef.current = false
        }
    }

    // Enter Fullscreen & Start Session
    const enterFullscreenAndStart = async () => {
        // Re-verify at the moment of the click: a device may have been unplugged or sharing stopped since the last check.
        const want = requiredRef.current
        const lost = []
        if (want.camera && !verifyStream('camera', previewStreamRef.current).ok) lost.push('camera')
        if (!verifyStream('microphone', previewStreamRef.current).ok) lost.push('microphone')
        if (want.screen && !verifyStream('screen', screenStreamRef.current).ok) lost.push('screen')
        if (lost.length) {
            lost.forEach((kind) => setPermStatus(kind, STATUS.ENDED, `Your ${kind} is no longer active.`,
                kind === 'screen' ? 'Click "Share again" to share your entire screen.' : 'Click Retry to start it again.'))
            return                                   // never start an interview without its required resources
        }

        // Clean up preview hardware tracks and AudioContext
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
            try { audioContextRef.current.close() } catch {}
            audioContextRef.current = null
        }
        if (previewStreamRef.current) {
            previewStreamRef.current.getTracks().forEach((t) => t.stop())
            previewStreamRef.current = null
        }
        if (previewStream) {
            previewStream.getTracks().forEach((t) => t.stop())
            setPreviewStream(null)
        }

        try {
            if (document.documentElement.requestFullscreen) {
                await Promise.race([
                    document.documentElement.requestFullscreen(),
                    new Promise((resolve) => setTimeout(resolve, 1200)),
                ])
            }
        } catch {
            // Sandboxed fallback
        }

        setStarted(true)
        await connectToAgent()
    }

    // Toggle controls
    const toggleMic = async () => {
        const next = !micOn
        if (roomRef.current?.localParticipant) {
            await roomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => {})
        }
        if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = next))
        }
        setMicOn(next)
    }

    const toggleCamera = async () => {
        const next = !cameraOn
        if (roomRef.current?.localParticipant) {
            await roomRef.current.localParticipant.setCameraEnabled(next).catch(() => {})
        }
        if (localStreamRef.current) {
            localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = next))
        }
        setCameraOn(next)
    }

    // In the room, screen sharing can stop at any time (the candidate clicks "Stop sharing"). That is surfaced at once,
    // counted as an integrity event, and can be fixed with one click.
    useEffect(() => {
        if (!started) { screenLostHandlerRef.current = null; return undefined }
        screenLostHandlerRef.current = () => {
            setScreenShareOn(false)
            if (requiredRef.current.screen && !terminatedRef.current) {
                setScreenLost(true)
                registerViolation('You stopped sharing your screen')
            }
        }
        return () => { screenLostHandlerRef.current = null }
    }, [started, registerViolation])

    const requestScreenShare = async () => {
        try {
            const stream = await askForScreen()
            const check = verifyStream('screen', stream)
            if (!check.ok) {
                stream.getTracks().forEach((t) => t.stop())
                setDeviceWarning(check.status === STATUS.WRONG_SURFACE
                    ? `${WRONG_SURFACE_COPY.message} ${WRONG_SURFACE_COPY.recovery}`
                    : 'Screen sharing could not be verified. Please try again.')
                return
            }
            screenStreamRef.current?.getTracks().forEach((t) => t.stop())
            screenStreamRef.current = stream
            const track = stream.getVideoTracks()[0]
            track.addEventListener('ended', () => onScreenTrackEnded(stream))
            const local = roomRef.current?.localParticipant
            if (local) {
                for (const pub of local.videoTrackPublications.values()) {
                    if (pub.source === Track.Source.ScreenShare && pub.track) {
                        await local.unpublishTrack(pub.track, false).catch(() => {})
                    }
                }
                await local.publishTrack(track, { source: Track.Source.ScreenShare, name: 'screen' })
            }
            if (screenVideoRef.current) {
                screenVideoRef.current.srcObject = new MediaStream([track])
                screenVideoRef.current.play?.().catch(() => {})
            }
            setScreenShareOn(true)
            setScreenLost(false)
            setDeviceWarning('')
        } catch (err) {
            const c = classifyMediaError('screen', err)
            setDeviceWarning(`${c.message} ${c.recovery}`)
        }
    }

    // -------------------------------------------------------------
    // ENDING THE INTERVIEW
    // Every way an interview can finish (timer, interviewer, candidate's voice, the button, an integrity stop)
    // goes through endInterview(reason). It is idempotent: the first caller wins and later ones are ignored.
    // -------------------------------------------------------------
    const withTimeout = (promise, ms) => Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms)),
    ])

    // Stop everything that listens or speaks, without touching the room or the saved recording.
    const stopSpeechAndCapture = () => {
        try { window.speechSynthesis?.cancel() } catch { /* nothing to cancel */ }
        try { recognitionRef.current?.stop() } catch { /* already stopped */ }
        try { roomRef.current?.localParticipant?.setMicrophoneEnabled(false) } catch { /* room already gone */ }
        if (agentAudioRef.current) { try { agentAudioRef.current.pause() } catch { /* ignore */ } }
    }

    const releaseMedia = () => {
        stopSpeechAndCapture()
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((t) => t.stop())
            localStreamRef.current = null
        }
        screenStreamRef.current?.getTracks().forEach((t) => t.stop())
        const room = roomRef.current
        if (room) {
            try {
                room.localParticipant?.trackPublications?.forEach((pub) => pub.track?.stop())
                room.disconnect()
            } catch { /* already disconnected */ }
        }
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }

    // While the last recording slices are still uploading, closing or reloading this page would lose them: ask the browser to confirm.
    useEffect(() => {
        if (endState !== 'ending' || uploadProgress.pending <= 0) return undefined
        const warn = (event) => { event.preventDefault(); event.returnValue = '' }
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
    }, [endState, uploadProgress.pending])

    const runCompletion = async () => {
        const steps = endStepsRef.current
        setEndState('ending')
        setEndError('')
        setSubmitting(true)
        try {
            stopSpeechAndCapture()
            // 1. Finish the recording and wait (bounded) for the upload to be accepted.
            if (!steps.recording) {
                await withTimeout(stopAndUploadRecording(), 135000).catch((err) => console.warn('Recording finalize:', err.message))
                steps.recording = true
            }
            // 2. Tell the interviewer service the session is over (best effort: it may already have completed it).
            if (!steps.agent) {
                await withTimeout(completeAgentInterview(driveId, roundNumber), 8000).catch(() => null)
                steps.agent = true
            }
            // 3. Submit completion. The server treats an already-completed interview as success.
            if (!steps.submit) {
                try {
                    await withTimeout(completeInterview(driveId, roundNumber), 15000)
                } catch (err) {
                    const already = err?.status === 409 || /already/i.test(err?.message || '')
                    if (!already) throw err
                }
                steps.submit = true
            }
            releaseMedia()
            setEndState('submitted')
            setTimeout(() => navigate('/candidate/room'), 2500)
        } catch (err) {
            console.error('Interview completion failed:', err?.message)
            stopSpeechAndCapture()
            setEndError(err?.message === 'timed out'
                ? 'Submitting is taking longer than expected.'
                : 'We could not submit your interview just now.')
            setEndState('failed')
        } finally {
            setSubmitting(false)
        }
    }

    const endInterview = (reason = 'user_ended') => {
        try { sessionStorage.removeItem(`wm-interview-start-${driveId}-${roundNumber}`) } catch { /* private mode */ }
        if (endingRef.current) return Promise.resolve()
        endingRef.current = true
        terminatedRef.current = true
        endReasonRef.current = reason
        clearTimeout(agentGoneTimerRef.current)
        console.info('Interview ending:', reason)
        return runCompletion()
    }
    const finishInterview = () => endInterview('user_ended')
    const retryCompletion = () => { if (endState === 'failed') runCompletion() }

    // -------------------------------------------------------------
    // PROCTORING EVENT LISTENERS (FULLSCREEN, TAB SWITCH, CLIPBOARD)
    // -------------------------------------------------------------
    useEffect(() => {
        if (!started) return
        const handleVisibility = () => {
            if (document.hidden) registerViolation('You switched away from this tab')
        }
        // The window also loses focus for reasons that are not the candidate's doing: the browser's own camera, microphone and
        // screen-share prompts, the picker for choosing a screen, a system notification. Those are ignored while one is open and
        // during the first moments of the interview, and a blur only counts if focus has not come back a moment later.
        const startedAt = Date.now()
        const handleBlur = () => {
            if (document.hidden || pickerOpenRef.current || Date.now() - startedAt < BLUR_GRACE_MS) return
            setTimeout(() => {
                if (!document.hidden && !document.hasFocus() && !pickerOpenRef.current) registerViolation('You switched to another window')
            }, BLUR_RECHECK_MS)
        }
        const handleFullscreenChange = () => {
            if (document.fullscreenElement) {
                fullscreenEnteredRef.current = true
                return
            }
            if (fullscreenEnteredRef.current) registerViolation('You exited fullscreen mode')
        }
        const handlePaste = () => {
            registerViolation('Clipboard paste detected. External text insertion is prohibited.')
        }

        document.addEventListener('visibilitychange', handleVisibility)
        window.addEventListener('blur', handleBlur)
        document.addEventListener('fullscreenchange', handleFullscreenChange)
        window.addEventListener('paste', handlePaste)

        return () => {
            document.removeEventListener('visibilitychange', handleVisibility)
            window.removeEventListener('blur', handleBlur)
            document.removeEventListener('fullscreenchange', handleFullscreenChange)
            window.removeEventListener('paste', handlePaste)
        }
    }, [started, registerViolation])

    useEffect(() => {
        if (!violationMessage || terminated) return
        const t = setTimeout(() => setViolationMessage(''), 2800)
        return () => clearTimeout(t)
    }, [violationMessage, terminated])

    useEffect(() => {
        if (!terminated) return
        const t = setTimeout(() => endInterview('integrity_violation'), 2500)
        return () => clearTimeout(t)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [terminated])

    // Unmount is only a fallback: leave the room and release the camera/mic even if the page is left mid-interview.
    useEffect(() => () => {
        clearTimeout(agentGoneTimerRef.current)
        try { window.speechSynthesis?.cancel() } catch { /* ignore */ }
        localStreamRef.current?.getTracks().forEach((t) => t.stop())
        roomRef.current?.disconnect()
    }, [])

    // The interview's own time limit, when the backend sets one.
    useEffect(() => {
        if (timeLimitSeconds > 0 && elapsedSeconds >= timeLimitSeconds) endInterview('time_limit')
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elapsedSeconds, timeLimitSeconds])

    // If the camera <video> loses its picture (the element was re-created, or the browser paused it), attach the track again
    // instead of leaving a frozen/black tile until the page is reloaded.
    useEffect(() => {
        if (connectState !== 'connected') return undefined
        const heal = () => {
            const video = videoRef.current
            const track = cameraTrackRef.current
            if (!video || !track || !cameraOn) return
            if (!video.srcObject || video.paused || video.readyState < 2) {
                try { track.attach(video); video.play?.().catch(() => {}) } catch { /* the track ended: the camera banner explains it */ }
            }
        }
        const timer = setInterval(heal, 3000)
        return () => clearInterval(timer)
    }, [connectState, cameraOn])

    // Clock
    useEffect(() => {
        if (connectState !== 'connected') return
        // Wall-clock based: counting ticks drifts slow when the tab is in the background (browsers throttle timers, and
        // an interview tab is often behind the screen-share picker or another window), and a reload used to restart it
        // at 00:00. The start time is kept for this interview in sessionStorage and cleared when it ends.
        const key = `wm-interview-start-${driveId}-${roundNumber}`
        let start = Number(sessionStorage.getItem(key)) || 0
        if (!start || Date.now() - start > 4 * 3600 * 1000) { start = Date.now(); sessionStorage.setItem(key, String(start)) }
        const tick = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000)))
        tick()
        const interval = setInterval(tick, 1000)
        document.addEventListener('visibilitychange', tick)
        return () => { clearInterval(interval); document.removeEventListener('visibilitychange', tick) }
    }, [connectState, driveId, roundNumber])

    const isNaturalVoice = (v) => {
        const n = v.name.toLowerCase()
        return n.includes('natural') || n.includes('online') || n.startsWith('google')
    }

    const getBestVoice = () => {
        if (typeof window === 'undefined' || !window.speechSynthesis) return null
        const voices = window.speechSynthesis.getVoices()
        if (!voices.length) return null
        const femaleNames = ['zira', 'samantha', 'aria', 'jenny', 'google us english', 'google uk english female', 'female']
        const matched = voices.filter((v) => femaleNames.some((n) => v.name.toLowerCase().includes(n)))
        return matched.sort((a, b) => (isNaturalVoice(b) ? 1 : 0) - (isNaturalVoice(a) ? 1 : 0))[0] || voices[0]
    }

    const speakText = useCallback((text) => {
        if (endingRef.current) return Promise.resolve()   // a late callback must not restart audio once ending has begun
        return new Promise((resolve) => {
            if (typeof window === 'undefined' || !window.speechSynthesis) {
                resolve()
                return
            }
            window.speechSynthesis.cancel()
            const utterance = new SpeechSynthesisUtterance(text.replace(/,/g, ', ').replace(/\./g, '. '))
            const voice = getBestVoice()
            if (voice) utterance.voice = voice
            utterance.rate = 0.95
            utterance.pitch = 1.05

            let resolved = false
            const finish = () => {
                if (resolved) return
                resolved = true
                setAgentSpeaking(false)
                resolve()
            }

            utterance.onstart = () => {
                setAgentSpeaking(true)
            }
            utterance.onend = finish
            utterance.onerror = finish

            setTimeout(finish, Math.max(3000, text.length * 90))
            window.speechSynthesis.speak(utterance)
        })
    }, [])

    useEffect(() => {
        agentSpeakingRef.current = agentSpeaking
    }, [agentSpeaking])

    // Continuous Speech Recognition
    useEffect(() => {
        if (!started || typeof window === 'undefined') return
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
        if (!SpeechRecognition) return

        let recognition = null
        let isStopped = false

        try {
            recognition = new SpeechRecognition()
            recognition.continuous = true
            recognition.interimResults = true
            recognition.lang = 'en-US'

            recognition.onresult = (event) => {
                if (agentSpeakingRef.current) return
                let text = ''
                for (let i = 0; i < event.results.length; i++) {
                    text += event.results[i][0].transcript + ' '
                }
                if (text.trim()) {
                    setCandidateAnswer(text.trim())
                }
            }

            recognition.onerror = (e) => {
                if (e.error !== 'no-speech' && e.error !== 'aborted' && e.error !== 'audio-capture') {
                    console.warn('SpeechRecognition event:', e.error)
                }
            }

            recognition.onend = () => {
                if (!isStopped && micOn && !terminatedRef.current) {
                    setTimeout(() => {
                        if (!isStopped && micOn && !terminatedRef.current) {
                            try { recognition.start() } catch {}
                        }
                    }, 250)
                }
            }

            recognitionRef.current = recognition
            if (micOn) {
                try { recognition.start() } catch {}
            }
        } catch (err) {
            console.warn('SpeechRecognition init error:', err)
        }

        return () => {
            isStopped = true
            try { recognition?.stop() } catch {}
        }
    }, [started, micOn])

    const generateAiFeedback = (question, answerText) => {
        const text = (answerText || '').trim()
        if (!text || text.length < 15) {
            return `Thank you for your response. To provide the strongest evaluation, try elaborating further with specific examples or architecture details. Let's proceed to the next question.`
        }
        const keywords = ['react', 'node', 'state', 'hook', 'database', 'sql', 'nosql', 'api', 'async', 'promise', 'component', 'debug', 'architecture', 'scalability', 'performance']
        const hasTechnicalKeyword = keywords.some((k) => text.toLowerCase().includes(k))

        if (hasTechnicalKeyword) {
            return `Excellent explanation! You touched upon relevant technical patterns and structured your response clearly. Let's move forward to the next topic.`
        }
        return `Good response. You articulated your thought process well. Let's continue with our next technical question.`
    }

    const currentQuestion = questions[currentQuestionIndex]
    const latestTranscript = transcripts[transcripts.length - 1]

    useEffect(() => {
        if (latestTranscript?.sender !== 'candidate' || agentSpeaking) return undefined
        setAiThinking(true)
        const timer = setTimeout(() => setAiThinking(false), 9000)   // never "think" forever if the reply is slow
        return () => clearTimeout(timer)
    }, [latestTranscript, agentSpeaking])
    useEffect(() => { if (agentSpeaking) setAiThinking(false) }, [agentSpeaking])

    const thinkingNow = !agentSpeaking && (aiThinking || isAIEvaluating)
    useEffect(() => {
        if (!thinkingNow) { setLongThink(false); return undefined }
        const timer = setTimeout(() => setLongThink(true), 3500)   // a long pause becomes "Preparing follow-up..."
        return () => clearTimeout(timer)
    }, [thinkingNow])
    const aravState = (connectState === 'connecting' || connectState === 'agent-joining') ? 'connecting'
        : agentSpeaking ? 'speaking'
        : thinkingNow ? (longThink ? 'followup' : 'thinking')
        : 'listening'

    // The interviewer says which question is active: follow it (match by id; intro lines without text are skipped).
    useEffect(() => {
        if (!agentProgress?.question_id || questions.length === 0) return
        const index = questions.findIndex((q) => q.id === agentProgress.question_id)
        if (index >= 0) setCurrentQuestionIndex(index)
    }, [agentProgress, questions])

    // Each question has its own timer: closing one records start / end / duration, then a new one starts at 00:00.
    const lastQuestionRef = useRef(null)
    useEffect(() => {
        const q = questions[currentQuestionIndex]
        if (!q) return
        const previous = lastQuestionRef.current
        if (previous && previous.id !== q.id) {
            const endedAt = Date.now()
            qLogRef.current.push({ questionId: previous.id, startedAt: previous.startedAt, endedAt, duration: Math.max(0, Math.round((endedAt - previous.startedAt) / 1000)) })
        }
        if (!previous || previous.id !== q.id) {
            lastQuestionRef.current = { id: q.id, startedAt: Date.now() }
            qStartRef.current = elapsedSeconds
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentQuestionIndex, questions])
    const questionSeconds = Math.max(0, elapsedSeconds - qStartRef.current)
    const questionLimit = Number(currentQuestion?.time_limit) > 0 ? Number(currentQuestion.time_limit) : 150
    const questionLeft = questionLimit - questionSeconds
    const timerTone = questionLeft <= 0 ? 'over' : questionLeft <= 10 ? 'critical' : questionLeft <= 30 ? 'near' : 'normal'
    const lo = Math.max(1, Math.floor(questionLimit / 60)), hi = Math.max(lo + 1, Math.ceil(questionLimit / 60))

    // Scratchpad: private, autosaved on this device for the interview.
    const notesKey = `wm-scratchpad-${driveId}-${roundNumber}`
    useEffect(() => { try { const saved = localStorage.getItem(notesKey); if (saved) setNotes(saved) } catch { /* storage blocked */ } }, [notesKey])
    useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(notesKey, notes) } catch { /* storage blocked */ } }, 600); return () => clearTimeout(t) }, [notes, notesKey])

    const handleSubmitAnswer = async (e) => {
        if (e) e.preventDefault()
        if (isAIEvaluating || submitting) return
        setIsAIEvaluating(true)

        const answerText = candidateAnswer.trim() || 'Candidate provided verbal response.'
        const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

        // 1. Add Candidate to transcript
        setTranscripts((prev) => [
            ...prev,
            {
                id: `cand-${Date.now()}`,
                sender: 'candidate',
                text: answerText,
                time: timestamp,
            },
        ])

        // 2. AI Feedback & Next Question
        const feedback = generateAiFeedback(currentQuestion, answerText)
        const isLast = currentQuestionIndex >= questions.length - 1

        if (isLast) {
            const concludingSpeech = `${feedback} Congratulations! You have successfully completed all technical questions for this interview. Great job!`
            setTranscripts((prev) => [
                ...prev,
                {
                    id: `ai-${Date.now()}`,
                    sender: 'agent',
                    text: concludingSpeech,
                    time: timestamp,
                },
            ])
            await speakText(concludingSpeech)
            setIsAIEvaluating(false)
            await finishInterview()
            return
        }

        const nextIndex = currentQuestionIndex + 1
        const nextQ = questions[nextIndex]
        const transitionSpeech = `${feedback} Question ${nextIndex + 1}: ${nextQ.question_text}`

        setTranscripts((prev) => [
            ...prev,
            {
                id: `ai-${Date.now()}`,
                sender: 'agent',
                text: transitionSpeech,
                time: timestamp,
            },
        ])

        setCurrentQuestionIndex(nextIndex)
        setCandidateAnswer('')
        setIsAIEvaluating(false)

        await speakText(transitionSpeech)
    }

    const handleRepeatQuestion = async () => {
        if (currentQuestion && !agentSpeaking) {
            await speakText(`Question ${currentQuestionIndex + 1}: ${currentQuestion.question_text}`)
        }
    }

    // Can the candidate continue? Only the resources this interview requires count.
    const gate = useMemo(() => {
        const statuses = { camera: perm.camera.status, microphone: perm.microphone.status, screen: perm.screen.status }
        const result = readiness(required, statuses)
        const requiredCount = Object.values(normalizeRequirements(required)).filter(Boolean).length
        return { ...result, requiredCount, readyCount: requiredCount - result.missing.length }
    }, [perm, required])
    const requiredKinds = Object.keys(required).filter((kind) => required[kind])

    // =============================================================
    // VIEW 1: PRE-INTERVIEW READINESS & PROCTORING PERMISSIONS GATE
    // =============================================================
    if (!started) {
        return (
            <div className='min-h-screen bg-bg text-ink flex flex-col'>
                {/* Header */}
                <header className='border-b border-line bg-card px-6 py-4 flex items-center justify-between'>
                    <div className='flex items-center gap-3'>
                        <img src={orgBrand?.logoUrl || logo} alt={orgBrand?.name || 'Workmate.IQ'} className='w-9 h-9 rounded-xl shadow-xs object-contain bg-white' onError={(e) => { e.currentTarget.src = logo }} />
                        <div>
                            <div className='flex items-center gap-2'>
                                <h1 className='font-display text-[16px] font-bold text-ink leading-none'>{orgBrand?.name || 'Workmate.IQ'}</h1>
                                <span className='text-[11px] font-semibold uppercase tracking-wider bg-accent/10 text-accent px-2 py-0.5 rounded-full'>
                                    Stage 1 of 2
                                </span>
                            </div>
                            <p className='text-[12px] text-text-secondary mt-0.5'>Hardware, Screen & Security Clearance</p>
                        </div>
                    </div>

                    <div className='flex items-center gap-3'>
                        <div className='flex items-center gap-2 bg-neutral-soft px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold text-text-secondary'>
                            <ShieldCheck size={14} className={gate.canContinue ? 'text-success' : 'text-amber-500'} />
                            <span>Permissions: <strong className='text-ink'>{gate.readyCount}/{gate.requiredCount} ready</strong></span>
                        </div>
                    </div>
                </header>

                {/* Main Content */}
                <main className='flex-1 max-w-6xl mx-auto w-full p-6 sm:p-8 flex flex-col justify-center'>
                    <div className='mb-6'>
                        <h2 className='text-2xl font-bold font-display text-ink tracking-tight'>
                            System & Device Readiness Check
                        </h2>
                        <p className='text-[13.5px] text-text-secondary mt-1 max-w-2xl'>
                            To keep the evaluation fair, this interview needs your {describeMissing(requiredKinds)}. Nothing else is requested, and the interview starts only once each of these is ready.
                        </p>
                    </div>

                    {hardwareError && (
                        <div className='mb-6 p-4 rounded-xl bg-danger-soft border border-danger/20 text-danger text-[13.5px] flex items-start gap-3'>
                            <AlertCircle size={18} className='shrink-0 mt-0.5' />
                            <div className='flex-1'>
                                <p className='font-semibold'>Hardware Access Notice</p>
                                <p className='mt-0.5 text-[13px] opacity-90'>{hardwareError}</p>
                            </div>
                            <button
                                onClick={startHardwareCheck}
                                className='inline-flex items-center gap-1 text-[12px] font-semibold underline shrink-0 hover:opacity-80'
                            >
                                <RefreshCw size={12} /> Retry Permissions
                            </button>
                        </div>
                    )}

                    <div className='grid lg:grid-cols-12 gap-6'>
                        {/* Left: Live Camera & Mic Audio Meter */}
                        <div className='lg:col-span-6 flex flex-col gap-4'>
                            <Card className='p-0 overflow-hidden flex flex-col bg-black/95 border-black/10 text-white relative shadow-soft rounded-2xl'>
                                <div className='relative aspect-video w-full bg-zinc-900 flex items-center justify-center overflow-hidden'>
                                    <video
                                        ref={previewVideoRef}
                                        autoPlay
                                        muted
                                        playsInline
                                        className={`w-full h-full object-cover transition-opacity duration-300 ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
                                    />

                                    {!required.camera && (
                                        <div className='absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center bg-zinc-900'>
                                            <div className='w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-white/50'>
                                                <Mic size={24} />
                                            </div>
                                            <p className='text-[14px] font-medium text-white'>Voice interview</p>
                                            <p className='text-[12px] text-zinc-400'>Your camera is not needed for this interview.</p>
                                        </div>
                                    )}

                                    {required.camera && !cameraReady && (
                                        <div className='absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-zinc-900'>
                                            <div className='w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-white/50'>
                                                <VideoOff size={24} />
                                            </div>
                                            <div>
                                                <p className='text-[14px] font-medium text-white'>Camera Stream Offline</p>
                                                <p className='text-[12px] text-zinc-400 mt-0.5'>
                                                    {hardwareChecking ? 'Requesting video stream...' : 'Click below to allow camera access'}
                                                </p>
                                            </div>
                                            <button
                                                onClick={startHardwareCheck}
                                                disabled={hardwareChecking}
                                                className='mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors'
                                            >
                                                <RefreshCw size={12} className={hardwareChecking ? 'animate-spin' : ''} />
                                                {hardwareChecking ? 'Checking...' : 'Enable Camera'}
                                            </button>
                                        </div>
                                    )}

                                    {/* Video Status Badge */}
                                    {required.camera && (
                                        <div className='absolute top-3 left-3 flex items-center gap-2'>
                                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full backdrop-blur-md ${cameraReady ? 'bg-emerald-500/80 text-white' : 'bg-red-500/80 text-white'}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${cameraReady ? 'bg-white animate-pulse' : 'bg-white'}`} />
                                                {cameraReady ? 'Camera Live' : 'Camera Disconnected'}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Audio Meter Bar */}
                                <div className='p-4 bg-zinc-900/90 border-t border-white/10 flex flex-col gap-2'>
                                    <div className='flex items-center justify-between text-[12px]'>
                                        <span className='flex items-center gap-1.5 text-zinc-300 font-medium'>
                                            <Volume2 size={14} className={micReady ? 'text-emerald-400' : 'text-zinc-500'} />
                                            Microphone Input Level
                                        </span>
                                        <span className={`text-[11.5px] font-semibold ${micReady ? 'text-emerald-400' : 'text-zinc-400'}`}>
                                            {micReady ? (audioLevel > 3 ? 'Audio Detected' : 'Connected (Listening)') : 'No Audio Detected'}
                                        </span>
                                    </div>
                                    <div className='w-full h-2.5 bg-white/10 rounded-full overflow-hidden p-0.5'>
                                        <div
                                            className={`h-full rounded-full transition-all duration-75 ${audioLevel > 30 ? 'bg-emerald-400' : 'bg-emerald-500'}`}
                                            style={{ width: `${Math.max(audioLevel, micReady ? 6 : 0)}%` }}
                                        />
                                    </div>
                                    <p className='text-[11px] text-zinc-400'>
                                        Say a few test words to verify that your voice registers on the meter above.
                                    </p>
                                </div>
                            </Card>

                            {/* Pro-Tips Box */}
                            <div className='p-4 rounded-xl bg-card border border-line flex items-start gap-3'>
                                <Lightbulb size={18} className='text-amber-500 shrink-0 mt-0.5' />
                                <div className='text-[12.5px] text-text-secondary leading-relaxed'>
                                    <p className='font-semibold text-ink'>Interview Environment Recommendations:</p>
                                    <ul className='mt-1 space-y-0.5 list-disc list-inside'>
                                        <li>Sit in a quiet, well-lit room facing your camera.</li>
                                        <li>Use headphones or earphones to prevent acoustic echo.</li>
                                        <li>Keep other tabs and background chat software closed.</li>
                                    </ul>
                                </div>
                            </div>
                        </div>

                        {/* Right: Security & Proctoring Checklist */}
                        <div className='lg:col-span-6 flex flex-col justify-between gap-4'>
                            <Card className='p-5 space-y-3'>
                                <h3 className='text-[14px] font-bold text-ink flex items-center gap-2'>
                                    <Languages size={16} className='text-accent' />
                                    Interview language
                                </h3>
                                <div className='flex flex-wrap gap-2' role='radiogroup' aria-label='Interview language'>
                                    {INTERVIEW_LANGUAGES.filter((lang) => (!availableLanguages || availableLanguages.includes(lang.value)) && (!languagePolicy?.allowed?.length || languagePolicy.allowed.includes(lang.value))).map((lang) => (
                                        <button
                                            key={lang.value}
                                            type='button'
                                            role='radio'
                                            aria-checked={interviewLanguage === lang.value}
                                            onClick={() => setInterviewLanguage(lang.value)}
                                            className={`min-h-[40px] px-3.5 rounded-full border text-[13px] font-medium transition-all duration-150 active:scale-95 ${interviewLanguage === lang.value ? 'border-accent bg-accent text-white shadow-sm' : 'border-line bg-card text-ink hover:border-accent/50 hover:bg-accent/5'}`}
                                        >
                                            {lang.native === lang.label ? lang.label : `${lang.label} · ${lang.native}`}
                                        </button>
                                    ))}
                                </div>
                                <p className='text-[12px] text-text-secondary'>Your interviewer will speak and listen in this language.{languagePolicy?.allowSwitch === false ? ' It cannot be changed during the interview.' : ' You can also ask them to switch at any time during the interview.'}</p>
                            </Card>
                            <Card className='p-5 space-y-4'>
                                <h3 className='text-[14px] font-bold text-ink flex items-center gap-2'>
                                    <ShieldCheck size={16} className='text-accent' />
                                    Readiness & Permission Checklist
                                </h3>

                                <div className='space-y-3'>
                                    {required.camera && (
                                        <PermissionRow
                                            icon={Video} title='Camera' hint='Visual feed required for identity and proctoring'
                                            state={perm.camera} actionLabel='Allow camera' retryLabel='Retry' busy={hardwareChecking}
                                            onAction={startHardwareCheck}
                                        />
                                    )}
                                    <PermissionRow
                                        icon={Mic} title='Microphone' hint='Conversational voice channel for the AI interviewer'
                                        state={perm.microphone} actionLabel='Allow microphone' retryLabel='Retry' busy={hardwareChecking}
                                        onAction={startHardwareCheck}
                                    />
                                    {required.screen && (
                                        <PermissionRow
                                            icon={ScreenShare} title='Screen' hint='Share your entire screen - you will only be asked once'
                                            state={perm.screen} actionLabel='Share screen' retryLabel='Share again'
                                            onAction={requestScreenPermission}
                                        />
                                    )}

                                    {/* 4. Anti-Cheat & Clipboard */}
                                    <div className={`p-3.5 rounded-xl border flex items-center justify-between bg-success-soft/50 border-success/30`}>
                                        <div className='flex items-center gap-3'>
                                            <div className='w-8 h-8 rounded-lg bg-success/15 text-success flex items-center justify-center'>
                                                <Copy size={16} />
                                            </div>
                                            <div>
                                                <p className='text-[13px] font-semibold text-ink leading-snug'>Clipboard & Anti-Cheat Monitor</p>
                                                <p className='text-[11.5px] text-text-secondary'>Pasting external AI or notes is strictly flagged</p>
                                            </div>
                                        </div>
                                        <span className='inline-flex items-center gap-1 text-[11.5px] font-bold text-success'>
                                            <Check size={14} /> Active
                                        </span>
                                    </div>

                                    {/* 5. Fullscreen Mode */}
                                    <div className='p-3.5 rounded-xl border border-line bg-card flex items-center justify-between'>
                                        <div className='flex items-center gap-3'>
                                            <div className='w-8 h-8 rounded-lg bg-neutral-soft text-text-secondary flex items-center justify-center'>
                                                <Maximize size={16} />
                                            </div>
                                            <div>
                                                <p className='text-[13px] font-semibold text-ink leading-snug'>Fullscreen Locking</p>
                                                <p className='text-[11.5px] text-text-secondary'>Enforced upon interview start ({MAX_VIOLATIONS} max warnings)</p>
                                            </div>
                                        </div>
                                        <span className='text-[11.5px] font-medium text-text-secondary'>Auto-engaged</span>
                                    </div>
                                </div>
                            </Card>

                            {/* Continue: ONE action, enabled only when every required permission is ready */}
                            <div className='space-y-2'>
                                <p
                                    role='status'
                                    className={`flex items-center justify-center gap-1.5 text-[12.5px] font-semibold ${gate.canContinue ? 'text-success' : 'text-amber-600'}`}
                                >
                                    {!requirementsLoaded ? 'Checking what this interview needs...'
                                        : gate.canContinue
                                            ? <><Check size={14} /> All required permissions are ready.</>
                                            : `Still needed: ${describeMissing(gate.missing)}.`}
                                </p>
                                <button
                                    onClick={enterFullscreenAndStart}
                                    disabled={!requirementsLoaded || !gate.canContinue}
                                    className={`w-full py-4 rounded-xl font-bold text-[14.5px] flex items-center justify-center gap-2 transition-all shadow-md ${
                                        requirementsLoaded && gate.canContinue
                                            ? 'bg-accent hover:bg-accent-dark text-white shadow-accent/25 hover:shadow-lg'
                                            : 'bg-neutral-soft text-text-secondary cursor-not-allowed border border-line'
                                    }`}
                                >
                                    Continue to Interview
                                    <ArrowRight size={15} />
                                </button>
                                <p className='text-center text-[11.5px] text-text-secondary'>
                                    Continuing starts the interview in fullscreen. By continuing, you agree to audio/video recording and integrity monitoring.
                                </p>
                            </div>
                        </div>
                    </div>
                </main>
            </div>
        )
    }

    // =============================================================
    // VIEW 2: ACTIVE LIVE INTERVIEW ROOM WITH REAL-TIME TRANSCRIPTS
    // =============================================================
    return (
        <div className='min-h-screen bg-bg flex flex-col select-none'>
            {/* Audio playback from LiveKit agent */}
            <audio ref={agentAudioRef} autoPlay />

            {screenLost && required.screen && (
                <div role='alert' className='bg-red-600 text-white px-4 py-2.5 text-[13px] font-semibold flex items-center justify-center gap-3 flex-wrap'>
                    <AlertTriangle size={15} /> Screen sharing has stopped. Share your entire screen again to continue.
                    <button onClick={requestScreenShare} className='bg-white text-red-700 px-3 py-1 rounded-lg text-[12.5px] font-bold hover:bg-red-50'>Share again</button>
                </div>
            )}
            {/* Hidden video element capturing screen-share frames for proctoring violation snapshots */}
            <video
                ref={screenVideoRef}
                autoPlay
                muted
                playsInline
                className='fixed w-px h-px opacity-0 pointer-events-none -z-10'
            />

            {/* Temporary integrity warning: slides in, stays about 2-3 seconds, slides out. Every event is also logged server-side. */}
            {violationMessage && (
                <div role='alert' aria-live='assertive' className='wm-toast fixed top-4 left-1/2 z-50 w-[min(92vw,30rem)] bg-red-600 text-white rounded-2xl shadow-lift px-4 py-3 flex items-start gap-3'>
                    <AlertTriangle size={18} className='shrink-0 mt-0.5' aria-hidden='true' />
                    <div className='text-[13.5px] leading-snug'>
                        <p className='font-bold'>Integrity Warning</p>
                        <p className='opacity-95'>{violationMessage}</p>
                    </div>
                </div>
            )}
            <style>{`
                .wm-toast { animation: wmToastIn .28s ease-out both, wmToastOut .3s ease-in 2.5s forwards; transform: translateX(-50%); }
                @keyframes wmToastIn { from { opacity:0; transform: translate(-50%, -14px); } to { opacity:1; transform: translate(-50%, 0); } }
                @keyframes wmToastOut { to { opacity:0; transform: translate(-50%, -14px); } }
                @keyframes wmRecPulse { 0%,100% { opacity:1; } 50% { opacity:.35; } }
                @keyframes wmQuestionIn { from { opacity:0; transform: translateY(6px); } to { opacity:1; transform:none; } }
                @media (prefers-reduced-motion: reduce) { .wm-toast, .wm-rec-dot, .wm-question { animation:none !important; } }
            `}</style>

            {/* Header: brand, session label, integrity + recording status */}
            <header className='border-b border-line bg-card shrink-0'>
                <div className='flex items-center justify-between gap-3 px-4 sm:px-6 py-3'>
                    <div className='flex items-center gap-3 min-w-0'>
                        <img src={orgBrand?.logoUrl || logo} alt={orgBrand?.name || 'WorkmateIQ'} className='w-9 h-9 rounded-full shrink-0 object-contain bg-white' onError={(e) => { e.currentTarget.src = logo }} />
                        <span className='font-display text-[16px] font-bold text-ink hidden sm:inline'>{orgBrand?.name || 'WorkmateIQ'}</span>
                        <span className='hidden sm:block w-px h-8 bg-line' aria-hidden='true' />
                        <div className='min-w-0'>
                            <p className='font-display text-[14.5px] font-bold text-ink leading-tight truncate'>Live AI Interview{roundNumber ? ` · Round ${roundNumber}` : ''}</p>
                            <p className='text-[11.5px] text-text-secondary truncate'>Live proctoring &amp; speech AI</p>
                        </div>
                    </div>
                    <div className='flex items-center gap-2 sm:gap-3 shrink-0'>
                        <span className={`hidden md:inline-flex items-center gap-2 text-[12.5px] font-semibold px-3.5 py-2 rounded-full ${
                            violationCount === 0 ? 'bg-success-soft text-success' : violationCount >= 2 ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning'
                        }`}>
                            <span className='w-2 h-2 rounded-full bg-current' aria-hidden='true' />
                            Integrity monitoring active{violationCount > 0 ? ` · ${violationCount}/${MAX_VIOLATIONS}` : ''}
                        </span>
                        {recordingState === 'error' ? (
                            <span role='status' className='inline-flex items-center gap-2 bg-amber-500 text-black text-[12.5px] font-bold px-3.5 py-2 rounded-full'>
                                <AlertTriangle size={13} aria-hidden='true' /> Recording issue
                            </span>
                        ) : (
                            <span role='timer' aria-label={`Interview time ${formatElapsed(elapsedSeconds)}`}
                                className='inline-flex items-center gap-2 bg-[#5E0A22] text-white text-[12.5px] font-bold px-3.5 py-2 rounded-full tabular-nums'>
                                {recordingState === 'recording' && <span className='wm-rec-dot w-2 h-2 rounded-full bg-red-400' style={{ animation: 'wmRecPulse 1.6s ease-in-out infinite' }} aria-hidden='true' />}
                                {recordingState === 'recording' ? 'REC' : <Clock size={13} aria-hidden='true' />} {formatElapsed(elapsedSeconds)}
                            </span>
                        )}
                    </div>
                </div>
                {/* One segment per question: done / current / upcoming */}
                {questions.length > 0 && (
                    <div className='flex gap-1.5 px-4 sm:px-6 pb-3' role='progressbar' aria-label='Interview progress' aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={currentQuestionIndex}>
                        {questions.map((q, idx) => (
                            <span key={q.id || idx} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${
                                idx < currentQuestionIndex ? 'bg-accent/60' : idx === currentQuestionIndex ? 'bg-[#5E0A22]' : 'bg-neutral-soft'
                            }`} />
                        ))}
                    </div>
                )}
            </header>

            <main className='flex-1 min-h-0 p-3 sm:p-4 min-[1200px]:p-6 grid gap-5 min-[1200px]:grid-cols-[minmax(0,1.7fr)_minmax(360px,1fr)] min-[1200px]:items-start max-w-[1600px] w-full mx-auto'>
                {/* ------------ Left: video, current question, controls ------------ */}
                <section aria-label='Interview video' className='flex flex-col gap-4 min-w-0'>
                    <div
                        className='group relative w-full aspect-[4/3] sm:aspect-video min-[1200px]:max-h-[calc(100vh-330px)] min-[1200px]:min-h-[340px] bg-black rounded-3xl overflow-hidden shadow-soft'
                        onClick={() => { setControlsOpen((v) => !v); setMoreOpen(false) }}
                    >
                        <video ref={videoRef} autoPlay muted playsInline className='w-full h-full object-cover' aria-label='Your camera' />

                        {!cameraOn && (
                            <div className='absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-900 text-white/80'>
                                <VideoOff size={34} aria-hidden='true' />
                                <p className='text-[13px] font-medium'>Camera off</p>
                            </div>
                        )}

                        {/* Whose turn it is */}
                        <span role='status' className='absolute top-3 left-3 inline-flex items-center gap-2 bg-[#5E0A22]/85 backdrop-blur-sm text-white text-[12.5px] font-semibold pl-2 pr-3.5 py-1.5 rounded-full pointer-events-none'>
                            <span className='w-7 h-7 rounded-full bg-accent flex items-center justify-center'>
                                {aravState === 'speaking' ? <Volume2 size={14} aria-hidden='true' /> : aravState === 'listening' ? <Mic size={14} aria-hidden='true' /> : <Loader2 size={14} className='animate-spin' aria-hidden='true' />}
                            </span>
                            {aravState === 'speaking' ? 'Arav is speaking' : aravState === 'listening' ? 'Your turn to speak' : aravState === 'connecting' ? 'Connecting to Arav' : 'Arav is thinking'}
                        </span>

                        {/* Arav: a floating participant tile. It sits top-right on small screens so it never covers the candidate. */}
                        <div className='absolute right-2 top-12 w-[104px] sm:w-[148px] min-[1200px]:top-auto min-[1200px]:bottom-3 min-[1200px]:right-3 min-[1200px]:w-[186px]' onClick={(e) => e.stopPropagation()}>
                            <AravTile state={aravState} />
                        </div>

                        {/* Live captions for what Arav says */}
                        {showCaptions && latestTranscript && (
                            <div aria-live='polite' className='absolute left-3 right-3 bottom-16 min-[1200px]:right-[210px] bg-black/80 backdrop-blur-sm text-white text-[13.5px] px-4 py-2.5 rounded-xl border border-white/10 flex items-start gap-2.5'>
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded shrink-0 mt-0.5 ${latestTranscript.sender === 'agent' ? 'bg-accent text-white' : 'bg-emerald-600 text-white'}`}>
                                    {latestTranscript.sender === 'agent' ? 'Arav' : 'You'}
                                </span>
                                <p className='flex-1 leading-snug line-clamp-2 font-medium'>{latestTranscript.text}</p>
                            </div>
                        )}

                        <div className='absolute bottom-3 left-3 inline-flex items-center gap-1.5 bg-black/70 text-white text-[11.5px] font-medium px-2.5 py-1 rounded-full pointer-events-none'>
                            <User size={12} aria-hidden='true' /> You (Candidate)
                        </div>

                        {/* Compact controls: shown on hover / keyboard focus / tap, or whenever something needs attention */}
                        <div
                            className={`absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 transition-opacity ${
                                controlsOpen || !micOn || !cameraOn || deviceWarning ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                            }`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button type='button' onClick={toggleMic} aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'} aria-pressed={!micOn} title={micOn ? 'Mic on' : 'Mic off'}
                                className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-white ${micOn ? 'bg-black/70 text-white hover:bg-black/85' : 'bg-red-600 text-white'}`}>
                                {micOn ? <Mic size={18} aria-hidden='true' /> : <MicOff size={18} aria-hidden='true' />}
                            </button>
                            <button type='button' onClick={toggleCamera} aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'} aria-pressed={!cameraOn} title={cameraOn ? 'Camera on' : 'Camera off'}
                                className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-white ${cameraOn ? 'bg-black/70 text-white hover:bg-black/85' : 'bg-red-600 text-white'}`}>
                                {cameraOn ? <Video size={18} aria-hidden='true' /> : <VideoOff size={18} aria-hidden='true' />}
                            </button>
                            <button type='button' onClick={() => setShowCaptions((c) => !c)} aria-label={showCaptions ? 'Turn captions off' : 'Turn captions on'} aria-pressed={showCaptions}
                                className={`h-11 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-bold backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-white ${showCaptions ? 'bg-white text-ink' : 'bg-black/70 text-white'}`}>
                                <Subtitles size={16} aria-hidden='true' /> CC {showCaptions ? 'On' : 'Off'}
                            </button>
                            <div className='relative'>
                                <button type='button' onClick={() => setMoreOpen((v) => !v)} aria-label='More options' aria-expanded={moreOpen}
                                    className='w-11 h-11 rounded-full flex items-center justify-center bg-black/70 text-white hover:bg-black/85 backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-white'>
                                    <MoreHorizontal size={18} aria-hidden='true' />
                                </button>
                                {moreOpen && (
                                    <div role='menu' className='absolute bottom-14 right-0 w-56 bg-card border border-line rounded-xl shadow-lift p-1.5 z-20'>
                                        <button type='button' role='menuitem' onClick={() => { setMoreOpen(false); requestScreenShare() }}
                                            className='w-full flex items-center gap-2 px-3 min-h-[44px] rounded-lg text-[13px] text-ink hover:bg-neutral-soft text-left'>
                                            {screenShareOn ? <ScreenShare size={15} aria-hidden='true' /> : <ScreenShareOff size={15} aria-hidden='true' />}
                                            {screenShareOn ? 'Screen sharing active' : 'Share screen'}
                                        </button>
                                        <button type='button' role='menuitem' onClick={() => { setMoreOpen(false); handleRepeatQuestion() }} disabled={agentSpeaking || isAIEvaluating}
                                            className='w-full flex items-center gap-2 px-3 min-h-[44px] rounded-lg text-[13px] text-ink hover:bg-neutral-soft text-left disabled:opacity-40'>
                                            <Volume2 size={15} aria-hidden='true' /> Repeat the question
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Current question with its countdown */}
                    <div className='rounded-2xl border border-[#F6D9E0] bg-gradient-to-r from-[#FFF3F5] to-white px-4 sm:px-5 py-4'>
                        {currentQuestion ? (
                            <div key={currentQuestion.id || currentQuestionIndex} className='wm-question flex items-center gap-4 sm:gap-5' style={{ animation: 'wmQuestionIn .3s ease-out both' }}>
                                <div role='timer' aria-label={`Time left on this question ${formatElapsed(Math.max(questionLeft, 0))}`} className='relative w-[72px] h-[72px] shrink-0'>
                                    <svg viewBox='0 0 72 72' className='w-full h-full -rotate-90' aria-hidden='true'>
                                        <circle cx='36' cy='36' r='30' fill='none' strokeWidth='6' className='stroke-neutral-soft' />
                                        <circle cx='36' cy='36' r='30' fill='none' strokeWidth='6' strokeLinecap='round'
                                            strokeDasharray={2 * Math.PI * 30}
                                            strokeDashoffset={2 * Math.PI * 30 * (1 - Math.min(1, Math.max(0, questionLeft / questionLimit)))}
                                            className={`transition-all duration-1000 ${timerTone === 'over' || timerTone === 'critical' ? 'stroke-red-600' : timerTone === 'near' ? 'stroke-amber-500' : 'stroke-[#5E0A22]'}`} />
                                    </svg>
                                    <div className='absolute inset-0 flex flex-col items-center justify-center leading-none'>
                                        <span className='text-[15px] font-bold text-ink tabular-nums'>{formatElapsed(Math.max(questionLeft, 0))}</span>
                                        <span className='text-[9px] font-semibold text-text-secondary mt-0.5'>{timerTone === 'over' ? 'TIME UP' : 'LEFT'}</span>
                                    </div>
                                </div>
                                <div className='min-w-0 flex-1'>
                                    <p className='text-[12px] font-semibold text-accent'>
                                        Question {currentQuestionIndex + 1} of {questions.length}
                                        <span className='text-text-secondary font-medium'> · about {lo}–{hi} min</span>
                                    </p>
                                    <h2 className='text-[17px] sm:text-[20px] font-bold text-ink leading-snug mt-0.5'>{currentQuestion.question_text}</h2>
                                </div>
                            </div>
                        ) : (
                            <div className='flex items-center gap-3 text-text-secondary py-1'>
                                <Loader2 size={22} className='text-accent animate-spin shrink-0' aria-hidden='true' />
                                <div>
                                    <p className='text-[14px] font-semibold text-ink'>Arav is getting started...</p>
                                    <p className='text-[12px]'>Your first question will appear here in a moment.</p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Problems the candidate can act on, with plain-language guidance */}
                    {networkIssue && (
                        <div role='alert' className='p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-[13px] text-amber-900 flex items-start gap-2'>
                            <Wifi size={16} className='shrink-0 mt-0.5' aria-hidden='true' />
                            <span><b>Connection interrupted.</b> We&apos;re trying to reconnect. Please stay on this page.</span>
                        </div>
                    )}
                    {recordingState === 'slow' && (
                        <div role='status' className='p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-[13px] text-amber-900 flex items-start gap-2'>
                            <AlertTriangle size={16} className='shrink-0 mt-0.5' aria-hidden='true' />
                            <span><b>Your connection is slow.</b> The recording is still being captured and will keep saving. Please stay on this page.</span>
                        </div>
                    )}
                    {recordingState === 'error' && (
                        <div role='alert' className='p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-[13px] text-amber-900 flex items-start gap-2'>
                            <AlertTriangle size={16} className='shrink-0 mt-0.5' aria-hidden='true' />
                            <span><b>Recording interrupted.</b> We&apos;re attempting to restore recording. Please remain on this page.</span>
                        </div>
                    )}
                    {audioBlocked && (
                        <div role='alert' className='p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-[13px] text-amber-900 flex items-center gap-2'>
                            <AlertTriangle size={16} className='shrink-0' aria-hidden='true' /> Your browser is blocking Arav&apos;s audio.
                            <button type='button' onClick={() => roomRef.current?.startAudio().then(() => setAudioBlocked(false))} className='ml-auto font-semibold underline shrink-0 min-h-[44px]'>Enable audio</button>
                        </div>
                    )}
                    {deviceWarning && (
                        <div role='alert' className='p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-[13px] text-amber-900 flex items-start gap-2'>
                            <AlertTriangle size={16} className='shrink-0 mt-0.5' aria-hidden='true' /> <span>{deviceWarning}</span>
                        </div>
                    )}
                    {connectError && connectState === 'failed' && (
                        <div role='alert' className='p-3.5 rounded-xl border border-red-200 bg-red-50 text-[13px] text-red-700 flex items-center gap-2'>
                            <AlertTriangle size={16} className='shrink-0' aria-hidden='true' /> {connectError}
                            <button type='button' onClick={connectToAgent} className='ml-auto font-semibold underline shrink-0 min-h-[44px]'>Retry</button>
                        </div>
                    )}

                    {/* Action row */}
                    <div className='flex items-center justify-center gap-2.5 flex-wrap'>
                        <button type='button' onClick={toggleMic} aria-pressed={!micOn}
                            className={`inline-flex items-center gap-2 min-h-[46px] px-5 rounded-full border text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-accent ${micOn ? 'border-line bg-card text-ink hover:bg-neutral-soft' : 'border-red-300 bg-red-50 text-red-700'}`}>
                            {micOn ? <Mic size={16} aria-hidden='true' /> : <MicOff size={16} aria-hidden='true' />} {micOn ? 'Mic on' : 'Mic off'}
                        </button>
                        <button type='button' onClick={handleRepeatQuestion} disabled={agentSpeaking || isAIEvaluating || !currentQuestion}
                            className='inline-flex items-center gap-2 min-h-[46px] px-5 rounded-full border border-line bg-card text-ink text-[14px] font-semibold hover:bg-neutral-soft disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent'>
                            <Volume2 size={16} aria-hidden='true' /> Repeat question
                        </button>
                        <button type='button' onClick={() => setEndConfirmOpen(true)} disabled={submitting}
                            className='inline-flex items-center gap-2 min-h-[46px] px-6 rounded-full bg-accent hover:bg-accent-dark text-white text-[14px] font-bold shadow-lift transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50'>
                            <LogOut size={16} aria-hidden='true' /> {submitting ? 'Submitting...' : 'End interview'}
                        </button>
                    </div>
                </section>

                {/* ------------ Right: dialogue feed, security monitor, scratchpad ------------ */}
                <aside aria-label='Interview details' className='min-w-0 flex flex-col gap-4'>
                    <section className='rounded-3xl border border-line bg-card shadow-soft flex flex-col h-[360px] min-[1200px]:h-[calc(100vh-470px)] min-[1200px]:min-h-[280px]' aria-label='Real-time dialogue feed'>
                        <div className='flex items-center justify-between px-5 pt-4 pb-3 shrink-0'>
                            <h2 className='font-display text-[15px] font-bold text-ink'>Real-time dialogue feed</h2>
                            {transcripts.length > 0 && <span className='text-[11px] text-text-secondary bg-neutral-soft px-2 py-0.5 rounded-full'>{transcripts.length}</span>}
                        </div>
                        <div className='flex-1 overflow-y-auto px-5 pb-4' aria-live='polite'>
                            {transcripts.length === 0 ? (
                                <div className='h-full flex flex-col items-center justify-center text-center text-text-secondary'>
                                    <MessageSquare size={26} className='mb-2 text-text-secondary/40' aria-hidden='true' />
                                    <p className='text-[13.5px] font-medium text-ink'>No speech recorded yet</p>
                                    <p className='text-[12px] mt-1 max-w-xs'>As you and the AI interviewer speak, the conversation will appear here.</p>
                                </div>
                            ) : (
                                <div className='space-y-3'>
                                    {transcripts.map((t) => (
                                        <div key={t.id} className={`flex items-end gap-2 ${t.sender === 'agent' ? 'justify-start' : 'justify-end'}`}>
                                            {t.sender === 'agent' && (
                                                <span className='w-7 h-7 rounded-full bg-accent text-white flex items-center justify-center shrink-0' aria-hidden='true'><Bot size={14} /></span>
                                            )}
                                            <div className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-[13px] leading-relaxed ${
                                                t.sender === 'agent' ? 'bg-gradient-to-br from-[#E94B6A] to-accent text-white rounded-bl-sm' : 'bg-neutral-soft text-ink rounded-br-sm'
                                            }`}>
                                                <p className={`text-[10.5px] font-semibold mb-0.5 ${t.sender === 'agent' ? 'text-white/80' : 'text-text-secondary'}`}>
                                                    {t.sender === 'agent' ? 'AI interviewer' : 'You'} · {t.time}
                                                </p>
                                                {t.text}
                                            </div>
                                        </div>
                                    ))}
                                    {(aravState === 'thinking' || aravState === 'followup') && (
                                        <div className='flex items-center gap-1 pl-9 text-text-secondary' aria-label='Arav is preparing a reply'>
                                            <span className='w-1.5 h-1.5 rounded-full bg-current animate-pulse' /><span className='w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:.2s]' /><span className='w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:.4s]' />
                                        </div>
                                    )}
                                    <div ref={transcriptEndRef} />
                                </div>
                            )}
                        </div>
                    </section>

                    <section className='rounded-3xl border border-line bg-card shadow-soft px-5 py-4' aria-label='Live security monitor'>
                        <h2 className='font-display text-[15px] font-bold text-ink mb-3'>Live security monitor</h2>
                        <ul className='grid grid-cols-2 gap-2.5 text-[13px]'>
                            {[
                                { ok: cameraOn, on: 'Camera active', off: 'Camera off' },
                                { ok: micOn, on: 'Mic active', off: 'Mic muted' },
                                { ok: !required.screen || screenShareOn, on: required.screen ? 'Screen shared' : 'One tab only', off: 'Screen sharing stopped' },
                                { ok: violationCount === 0, on: 'No window switch', off: `Warnings ${violationCount}/${MAX_VIOLATIONS}` },
                            ].map((r) => (
                                <li key={r.on} className={`flex items-center gap-2 rounded-xl px-3 py-2.5 font-medium ${r.ok ? 'bg-neutral-soft/70 text-ink' : 'bg-danger-soft text-danger'}`}>
                                    {r.ok ? <CheckCircle2 size={16} className='text-success shrink-0' aria-hidden='true' /> : <AlertTriangle size={16} className='shrink-0' aria-hidden='true' />}
                                    <span className='leading-tight'>{r.ok ? r.on : r.off}</span>
                                </li>
                            ))}
                        </ul>
                        {required.screen && !screenShareOn && (
                            <button type='button' onClick={requestScreenShare} className='mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-danger underline min-h-[44px]'>
                                <ScreenShareOff size={14} aria-hidden='true' /> Screen sharing stopped - share again
                            </button>
                        )}
                        <p className='mt-3 text-[12px] text-text-secondary'>Please stay in this tab and don&apos;t close the browser.</p>
                    </section>

                    <details className='rounded-3xl border border-line bg-card shadow-soft px-5 py-3 group/notes'>
                        <summary className='flex items-center gap-2 cursor-pointer min-h-[44px] font-display text-[15px] font-bold text-ink list-none'>
                            <Copy size={15} aria-hidden='true' /> Scratchpad <span className='text-[11.5px] font-medium text-text-secondary'>private, not submitted</span>
                        </summary>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder='Jot down key points before speaking...'
                            aria-label='Private scratchpad'
                            className='w-full h-36 mt-2 mb-1 resize-none bg-card border border-line rounded-xl p-3 text-[13px] text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 leading-relaxed font-mono'
                        />
                    </details>
                </aside>
            </main>

            {endState !== 'idle' && (
                <div role='alertdialog' aria-modal='true' aria-labelledby='end-title' className='fixed inset-0 z-[60] bg-white/95 backdrop-blur-sm flex items-center justify-center p-6'>
                    <div className='max-w-md w-full text-center'>
                        {endState === 'ending' && (
                            <>
                                <Loader2 size={34} className='mx-auto text-accent animate-spin' aria-hidden='true' />
                                <h2 id='end-title' className='font-display text-[20px] font-bold text-ink mt-4'>Finishing your interview</h2>
                                <p className='text-[13.5px] text-text-secondary mt-2'>Saving your recording and answers. Please keep this page open.</p>
                                {uploadProgress.pending > 0 && (
                                    <p className='text-[12.5px] text-text-secondary mt-2' role='status' aria-live='polite'>
                                        Uploading your recording: {Math.max(uploadProgress.captured - uploadProgress.pending, 0)} of {uploadProgress.captured} parts saved. Closing this page now would lose the rest.
                                    </p>
                                )}
                            </>
                        )}
                        {endState === 'submitted' && (
                            <>
                                <CheckCircle2 size={40} className='mx-auto text-success' aria-hidden='true' />
                                <h2 id='end-title' className='font-display text-[20px] font-bold text-ink mt-4'>Interview submitted</h2>
                                <p className='text-[13.5px] text-text-secondary mt-2'>Thank you. Your responses have been sent for review.</p>
                                <button type='button' onClick={() => navigate('/candidate/room')} className='mt-5 inline-flex items-center justify-center min-h-[46px] px-6 rounded-full bg-accent hover:bg-accent-dark text-white text-[14px] font-bold'>Go to my interviews</button>
                            </>
                        )}
                        {endState === 'failed' && (
                            <>
                                <AlertTriangle size={38} className='mx-auto text-amber-600' aria-hidden='true' />
                                <h2 id='end-title' className='font-display text-[20px] font-bold text-ink mt-4'>Your interview has ended</h2>
                                <p className='text-[13.5px] text-text-secondary mt-2'>{endError} Your camera and microphone are off. Please try again.</p>
                                <button type='button' onClick={retryCompletion} className='mt-5 inline-flex items-center justify-center min-h-[46px] px-6 rounded-full bg-accent hover:bg-accent-dark text-white text-[14px] font-bold'>Try again</button>
                            </>
                        )}
                    </div>
                </div>
            )}

            <ConfirmModal
                open={endConfirmOpen}
                onClose={() => setEndConfirmOpen(false)}
                title='End interview?'
                confirmLabel='End Interview'
                cancelLabel='Continue Interview'
                danger
                onConfirm={async () => { await finishInterview(); setEndConfirmOpen(false) }}
            >
                <p className='text-[13.5px] text-text-secondary leading-relaxed'>
                    Are you sure you want to end this interview? Your current progress will be submitted.
                </p>
            </ConfirmModal>
        </div>
    )
}

export default InterviewRoomPage


// One line of the permission checklist: what it is, whether it is really ready, and - when it is not - exactly
// what is wrong and how to fix it.
function PermissionRow({ icon, title, hint, state, actionLabel, retryLabel, onAction, busy = false }) {
    const status = state?.status || STATUS.IDLE
    const ready = status === STATUS.READY
    const requesting = status === STATUS.REQUESTING || busy
    const failed = [STATUS.BLOCKED, STATUS.CANCELLED, STATUS.UNAVAILABLE, STATUS.ENDED, STATUS.WRONG_SURFACE].includes(status)
    return (
        <div className={`p-3.5 rounded-xl border transition-colors ${ready ? 'bg-success-soft/50 border-success/30' : failed ? 'bg-amber-50/60 border-amber-300/70' : 'bg-card border-line'}`}>
            <div className='flex items-center justify-between gap-3'>
                <div className='flex items-center gap-3 min-w-0'>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ready ? 'bg-success/15 text-success' : failed ? 'bg-amber-100 text-amber-700' : 'bg-neutral-soft text-text-secondary'}`}>
                        {React.createElement(icon, { size: 16 })}
                    </div>
                    <div className='min-w-0'>
                        <p className='text-[13px] font-semibold text-ink leading-snug'>{title}</p>
                        <p className='text-[11.5px] text-text-secondary'>{hint}</p>
                    </div>
                </div>
                {ready ? (
                    <span className='inline-flex items-center gap-1 text-[11.5px] font-bold text-success shrink-0'><Check size={14} /> Ready</span>
                ) : requesting ? (
                    <span className='inline-flex items-center gap-1.5 text-[11.5px] font-medium text-text-secondary shrink-0'>
                        <Loader2 size={13} className='animate-spin' /> Waiting for your browser...
                    </span>
                ) : (
                    <button
                        type='button'
                        onClick={onAction}
                        className={`text-[11.5px] font-semibold px-3 py-1.5 rounded-lg transition-colors shrink-0 ${failed ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-accent hover:bg-accent-dark text-white'}`}
                    >
                        {failed ? retryLabel : actionLabel}
                    </button>
                )}
            </div>
            {failed && (state.message || state.recovery) && (
                <p className='mt-2.5 text-[12px] text-amber-800 leading-relaxed'>
                    <span className='font-semibold'>{state.message}</span> {state.recovery}
                </p>
            )}
        </div>
    )
}
