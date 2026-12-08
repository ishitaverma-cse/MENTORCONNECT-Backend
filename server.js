import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { supabase } from './config/supabase.js'

dotenv.config()

const app = express()
const httpServer = createServer(app)

const PORT = process.env.PORT || 5000

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  credentials: true,
}))

app.use(express.json())

// Socket.IO
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL,
    methods: ['GET', 'POST'],
    credentials: true,
  },
})

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`)

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`)
  })
})

// Health check
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'MENTORCONNECT Backend is running!',
  })
})

// Supabase connection test
app.get('/api/test-supabase', async (req, res) => {
  try {
    const { error } = await supabase
      .from('profiles')
      .select('id')
      .limit(1)

    if (error) {
      throw error
    }

    res.status(200).json({
      success: true,
      message: 'Backend connected to Supabase successfully!',
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    })
  }
})

// Server
httpServer.listen(PORT, () => {
  console.log(`MENTORCONNECT server running on port ${PORT}`)
})
