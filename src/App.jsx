import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import useAuthStore from './store/authStore'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import ActivityDetail from './pages/ActivityDetail'
import Publish from './pages/Publish'
import Profile from './pages/Profile'
import LoadingScreen from './components/LoadingScreen'

function App() {
  const { user, init, initialized } = useAuthStore()

  useEffect(() => {
    init()
  }, [])

  if (!initialized) return <LoadingScreen />

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={user ? <Home /> : <Navigate to="/login" />} />
        <Route path="/login" element={!user ? <Login /> : <Navigate to="/" />} />
        <Route path="/register" element={!user ? <Register /> : <Navigate to="/" />} />
        <Route path="/activity/:id" element={<ActivityDetail />} />
        <Route path="/publish" element={user ? <Publish /> : <Navigate to="/login" />} />
        <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" />} />
        <Route path="/profile/:id" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
