import express from 'express'
import {
    createSession,
    joinSession,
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

export default router
