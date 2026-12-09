import express from 'express'
import { createSession } from '../controllers/sessionController.js'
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

export default router
