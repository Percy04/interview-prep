"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Mic, Square, Volume2, Loader } from "lucide-react"
import { generateInterviewQuestion, analyzeResponse, type InterviewContext } from "@/lib/interview-engine"

interface InterviewSessionProps {
  state: any
  onComplete: (scores: number[]) => void
}

export function InterviewSession({ state, onComplete }: InterviewSessionProps) {
  const [isListening, setIsListening] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [transcript, setTranscript] = useState("")
  const [aiMessage, setAiMessage] = useState("")
  const [questionsAsked, setQuestionsAsked] = useState(0)
  const [responses, setResponses] = useState<string[]>([])
  const [scores, setScores] = useState<number[]>([])
  const [silenceTimer, setSilenceTimer] = useState<NodeJS.Timeout | null>(null)
  const [isLoadingQuestion, setIsLoadingQuestion] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [expectedKeywords, setExpectedKeywords] = useState<string[]>([])
  const recognitionRef = useRef<any>(null)
  const synthesisRef = useRef<SpeechSynthesis | null>(null)
  const silenceThresholdRef = useRef(3000)

  // Initialize Web Speech API
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition()
      recognitionRef.current.continuous = true
      recognitionRef.current.interimResults = true
      recognitionRef.current.language = "en-US"

      recognitionRef.current.onresult = (event: any) => {
        let interimTranscript = ""
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcriptSegment = event.results[i][0].transcript
          if (event.results[i].isFinal) {
            setTranscript((prev) => prev + transcriptSegment + " ")
            if (silenceTimer) clearTimeout(silenceTimer)
            setSilenceTimer(
              setTimeout(() => {
                handleAutoSubmit()
              }, silenceThresholdRef.current),
            )
          } else {
            interimTranscript += transcriptSegment
          }
        }
        if (interimTranscript) {
          setTranscript((prev) => {
            const base = prev.split(" ").slice(0, -1).join(" ")
            return base ? base + " " + interimTranscript : interimTranscript
          })
        }
      }

      recognitionRef.current.onend = () => {
        setIsListening(false)
      }
    }

    synthesisRef.current = window.speechSynthesis
    return () => {
      if (silenceTimer) clearTimeout(silenceTimer)
    }
  }, [silenceTimer])

  useEffect(() => {
    loadNextQuestion()
  }, [])

  const startListening = () => {
    if (recognitionRef.current) {
      setTranscript("")
      setIsListening(true)
      if (silenceTimer) clearTimeout(silenceTimer)
      recognitionRef.current.start()
    }
  }

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop()
      setIsListening(false)
    }
    if (silenceTimer) clearTimeout(silenceTimer)
  }

  const speakAiMessage = (message: string) => {
    setAiMessage(message)
    if (synthesisRef.current) {
      synthesisRef.current.cancel()

      const utterance = new SpeechSynthesisUtterance(message)
      utterance.rate = 1
      utterance.pitch = 1
      utterance.volume = 1

      synthesisRef.current.speak(utterance)
      setIsSpeaking(true)

      utterance.onend = () => {
        setIsSpeaking(false)
        startListening()
      }
    }
  }

  const loadNextQuestion = async () => {
    setIsLoadingQuestion(true)
    try {
      const context: InterviewContext = {
        role: state.role || "Software Engineer",
        level: state.level || "Mid",
        cvSummary: state.uploads?.cv?.content,
        jdSummary: state.uploads?.jd?.content,
        previousResponses: responses,
        scores,
      }

      const analysis = await generateInterviewQuestion(context, questionsAsked)
      setAiMessage(analysis.question)
      setExpectedKeywords(analysis.expectedKeywords)

      // Speak the question
      speakAiMessage(analysis.question)
    } catch (error) {
      console.error("[v0] Error loading question:", error)
      setAiMessage("Tell me about your experience.")
      speakAiMessage("Tell me about your experience.")
    } finally {
      setIsLoadingQuestion(false)
    }
  }

  const handleAutoSubmit = () => {
    if (transcript.trim() && !isAnalyzing) {
      submitResponse()
    }
  }

  const submitResponse = async () => {
    stopListening()
    if (synthesisRef.current) synthesisRef.current.cancel()

    const userResponse = transcript.trim()
    if (!userResponse) return

    setIsAnalyzing(true)
    try {
      // Analyze response using AI
      const context: InterviewContext = {
        role: state.role || "Software Engineer",
        level: state.level || "Mid",
        cvSummary: state.uploads?.cv?.content,
        jdSummary: state.uploads?.jd?.content,
        previousResponses: responses,
        scores,
      }

      const analysis = await analyzeResponse(userResponse, expectedKeywords, context)

      // Store response and score
      setResponses((prev) => [...prev, userResponse])
      setScores((prev) => [...prev, analysis.score])

      console.log(`[v0] Response analyzed - Score: ${analysis.score}/10`)
      console.log(`[v0] Feedback: ${analysis.feedback}`)

      if (questionsAsked < 7) {
        // Load next question
        setQuestionsAsked(questionsAsked + 1)
        setTranscript("")
        await loadNextQuestion()
      } else {
        // Interview complete
        const finalScores = [...scores, analysis.score]
        console.log("[v0] Interview complete with scores:", finalScores)
        onComplete(finalScores)
      }
    } catch (error) {
      console.error("[v0] Error submitting response:", error)
    } finally {
      setIsAnalyzing(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-4 py-8">
      <Card className="w-full max-w-2xl border-slate-800 bg-slate-900/50 backdrop-blur">
        <div className="p-8 md:p-12">
          {/* Header */}
          <div className="mb-8">
            <h2 className="text-3xl font-bold text-white mb-2">Interview in Progress</h2>
            <div className="flex items-center justify-between">
              <p className="text-slate-400">Question {questionsAsked + 1} of 8</p>
              <div className="w-48 h-1 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${((questionsAsked + 1) / 8) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* AI Message */}
          <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-6 mb-8">
            <p className="text-slate-400 text-sm font-semibold mb-2 flex items-center gap-2">
              <Volume2 className="w-4 h-4" />
              AI Coach {isSpeaking && <span className="animate-pulse text-blue-400">Speaking...</span>}
              {isLoadingQuestion && <Loader className="w-4 h-4 animate-spin text-blue-400" />}
            </p>
            <p className="text-white text-lg leading-relaxed">{aiMessage || "Loading your question..."}</p>
          </div>

          {/* User Transcript */}
          <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-6 mb-8 min-h-24">
            <p className="text-slate-400 text-sm font-semibold mb-2 flex items-center gap-2">
              <Mic className="w-4 h-4" />
              {isListening ? "Listening..." : "Your Response"}
              {isAnalyzing && <Loader className="w-4 h-4 animate-spin text-blue-400" />}
            </p>
            <p className="text-slate-300">
              {transcript || (isListening ? "Speak now..." : "Click the microphone to start speaking")}
            </p>
          </div>

          {/* Score Indicators */}
          {scores.length > 0 && (
            <div className="mb-6 p-4 bg-slate-800/30 border border-slate-700 rounded-lg">
              <p className="text-xs font-semibold text-slate-400 mb-2">Recent Scores</p>
              <div className="flex gap-2">
                {scores.slice(-3).map((score, idx) => (
                  <div
                    key={idx}
                    className="flex-1 text-center py-2 rounded bg-slate-700/50 text-sm font-semibold text-white"
                  >
                    {score}/10
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="flex gap-3 flex-col sm:flex-row">
            <Button
              onClick={isListening ? stopListening : startListening}
              disabled={isSpeaking || isLoadingQuestion || isAnalyzing}
              size="lg"
              className={`flex-1 font-semibold text-white ${
                isListening ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {isListening ? (
                <>
                  <Square className="w-4 h-4 mr-2" />
                  Stop Recording
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 mr-2" />
                  Start Recording
                </>
              )}
            </Button>
            <Button
              onClick={submitResponse}
              disabled={!transcript || isListening || isSpeaking || isAnalyzing || isLoadingQuestion}
              size="lg"
              className="flex-1 bg-white text-black hover:bg-slate-100 font-semibold disabled:opacity-50"
            >
              {isAnalyzing ? (
                <>
                  <Loader className="w-4 h-4 mr-2 animate-spin" />
                  Analyzing...
                </>
              ) : (
                "Submit & Next"
              )}
            </Button>
          </div>

          {/* Help Text */}
          <p className="text-xs text-slate-500 text-center mt-4">
            Tip: Pause for 3+ seconds to auto-submit your response
          </p>
        </div>
      </Card>
    </div>
  )
}
