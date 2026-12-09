import express from 'express'
import {
    createSession,
    joinSession,
    startSession,
    endSession,
    getMySessions,
} from '../controllers/sessionController.js'
import {
    authenticateUser,
    authorizeRole,
} from '../middleware/authMiddleware.js'

const router = express.Router()

// Create a session (Mentors only)
router.post(
    '/',
    authenticateUser,
    authorizeRole('mentor'),
    createSession
)

// Join a session (Students only)
router.post(
    '/join',
    authenticateUser,
    authorizeRole('student'),
    joinSession
)

// Start a session (Mentors only)
router.post(
    '/start',
    authenticateUser,
    authorizeRole('mentor'),
    startSession
)

// End a session (Mentors only)
router.post(
    '/end',
    authenticateUser,
    authorizeRole('mentor'),
    endSession
)

// Get logged-in user's sessions (Mentors and Students)
router.get(
    '/my',
    authenticateUser,
    authorizeRole('mentor', 'student'),
    getMySessions
)

export default router
