import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { supabase } from './config/supabase.js'
import sessionRoutes from './routes/sessionRoutes.js'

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

// Session Management Routes
app.use('/api/sessions', sessionRoutes)

// Socket.IO
const io = new Server(httpServer, {
    cors: {
        origin: process.env.FRONTEND_URL,
        methods: ['GET', 'POST'],
        credentials: true,
    },
})

// Socket.IO JWT Authentication
io.use(async (socket, next) => {
    try {
        const accessToken = socket.handshake.auth?.accessToken

        if (!accessToken) {
            return next(new Error('Authentication required.'))
        }

        const { data: { user }, error } = await supabase.auth.getUser(accessToken)

        if (error || !user) {
            console.error('Socket token verification error:', {
                message: error?.message,
                status: error?.status,
                code: error?.code,
            })

            return next(new Error('Invalid or expired authentication token.'))
        }

        socket.user = user

        next()
    } catch (error) {
        console.error('Socket authentication failed:', error.message)
        next(new Error('Socket authentication failed.'))
    }
})

// Authenticated Socket Connections
io.on('connection', (socket) => {
    console.log(`Authenticated socket connected: ${socket.user.id}`)

    socket.on('disconnect', () => {
        console.log(`Socket disconnected: ${socket.user.id}`)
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
