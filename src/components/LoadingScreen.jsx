export default function LoadingScreen() {
  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-3xl animate-pulse">
        🤝
      </div>
      <p className="text-gray-400 text-sm animate-pulse">加载中...</p>
    </div>
  )
}
