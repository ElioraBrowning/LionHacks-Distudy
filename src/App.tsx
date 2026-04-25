import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { 
  Trophy, 
  Upload, 
  MessageSquare, 
  ChevronRight, 
  Edit3, 
  Send, 
  Sparkles,
  ArrowLeft,
  XCircle,
  BrainCircuit,
  GraduationCap,
  RefreshCw,
  Download,
  ArrowDown,
  Zap,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// --- Types ---
type Difficulty = 'Easy' | 'Medium' | 'Hard';

interface FileAttachment {
  name: string;
  mimeType: string;
  data: string; // base64
}

interface Question {
  id: number;
  difficulty: Difficulty;
  question: string;
  options: string[];
  correct: string;
  explanation: string;
}

type View = 'professor-upload' | 'professor-edit' | 'student-quiz' | 'answer-key';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

function AutoResizeTextarea({ 
  value, 
  onChange, 
  className, 
  placeholder,
  rows = 1
}: { 
  value: string; 
  onChange: (val: string) => void; 
  className?: string;
  placeholder?: string;
  rows?: number;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const target = textareaRef.current;
    if (target) {
      target.style.height = 'auto';
      target.style.height = `${target.scrollHeight}px`;
    }
  }, [value]);

  return (
    <textarea
      ref={textareaRef}
      value={value}
      rows={rows}
      placeholder={placeholder}
      className={className}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function FormattedText({ text, className = "" }: { text: string, className?: string }) {
  return (
    <div className={`markdown-body ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>('professor-upload');
  
  // Professor State
  const [contextText, setContextText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [quizData, setQuizData] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isFileLoading, setIsFileLoading] = useState(false);
  const [numQuestions, setNumQuestions] = useState(5);
  const [checklist, setChecklist] = useState({
    explanations: true,
    technical: false,
    simplified: false,
    shuffled: true,
    scenario: false
  });
  
  // Student State
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [studentAnswers, setStudentAnswers] = useState<Record<number, string>>({});
  const [studyPoints, setStudyPoints] = useState(0);
  const [quizStartTime, setQuizStartTime] = useState<number | null>(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  
  // AI Tutor State
  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const [userMsg, setUserMsg] = useState("");
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [activeChatQ, setActiveChatQ] = useState<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [showJumpToPresent, setShowJumpToPresent] = useState(false);

  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    if (scrollHeight - scrollTop - clientHeight > 100) {
      setShowJumpToPresent(true);
    } else {
      setShowJumpToPresent(false);
    }
  };

  const jumpToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (chatLog.length > 0) {
      jumpToBottom();
    }
  }, [chatLog, isAiTyping]);

  // Gamification State
  const [streak, setStreak] = useState(0);
  const [badges, setBadges] = useState<string[]>([]);
  const [leaderboard, setLeaderboard] = useState<{name: string, score: number}[]>([
    { name: "NeuralKnight", score: 4500 },
    { name: "LogicLeopard", score: 3800 },
    { name: "DataDolphin", score: 3200 },
    { name: "StudySerpent", score: 2900 },
    { name: "CodeCobra", score: 2500 }
  ]);

  // Load gamification data
  useEffect(() => {
    const savedStreak = localStorage.getItem('DISTUDY_STREAK');
    const savedBadges = localStorage.getItem('DISTUDY_BADGES');
    if (savedStreak) setStreak(parseInt(savedStreak));
    if (savedBadges) setBadges(JSON.parse(savedBadges));
  }, []);

  const updateGamification = (score: number, total: number) => {
    // Update Streak
    const newStreak = streak + 1;
    setStreak(newStreak);
    localStorage.setItem('DISTUDY_STREAK', newStreak.toString());

    // Award Badges
    const newBadges = [...badges];
    if (score === total && !newBadges.includes('Perfect Score')) {
      newBadges.push('Perfect Score');
    }
    if (elapsedTime < 60 && !newBadges.includes('Speed Demon')) {
      newBadges.push('Speed Demon');
    }
    if (newStreak >= 3 && !newBadges.includes('3-Day Streak')) {
      newBadges.push('3-Day Streak');
    }
    
    setBadges(newBadges);
    localStorage.setItem('DISTUDY_BADGES', JSON.stringify(newBadges));

    // Update Local Leaderboard Simulation
    const updatedLeaderboard = [...leaderboard, { name: "You (Scholar)", score: studyPoints + (score * 50) }]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    setLeaderboard(updatedLeaderboard);
  };

  // Timer logic
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (view === 'student-quiz' && quizStartTime) {
      interval = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - quizStartTime) / 1000));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [view, quizStartTime]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Persistence Loading
  const [progressHistory, setProgressHistory] = useState<{ date: string; score: number; total: number; missedIndices: number[] }[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem('DISTUDY_SESSION');
    const history = localStorage.getItem('DISTUDY_HISTORY');
    
    if (history) {
      try {
        setProgressHistory(JSON.parse(history));
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }
  }, []);

  const saveHistory = (score: number, total: number, missed: number[]) => {
    const newEntry = {
      date: new Date().toISOString(),
      score,
      total,
      missedIndices: missed
    };
    const updated = [newEntry, ...progressHistory].slice(0, 10);
    setProgressHistory(updated);
    localStorage.setItem('DISTUDY_HISTORY', JSON.stringify(updated));
  };

  const saveSession = () => {
    const session = {
      quizData,
      studentAnswers,
      currentQIndex,
      studyPoints,
      quizStartTime,
      view,
      elapsedTime
    };
    localStorage.setItem('DISTUDY_SESSION', JSON.stringify(session));
  };

  const resumeSession = () => {
    const saved = localStorage.getItem('DISTUDY_SESSION');
    if (saved) {
      const session = JSON.parse(saved);
      setQuizData(session.quizData);
      setStudentAnswers(session.studentAnswers);
      setCurrentQIndex(session.currentQIndex);
      setStudyPoints(session.studyPoints);
      setQuizStartTime(session.quizStartTime || Date.now());
      setElapsedTime(session.elapsedTime || 0);
      setView(session.view);
    }
  };

  const downloadQuiz = () => {
    const data = {
      title: "Distudy Assignment",
      date: new Date().toLocaleDateString(),
      quiz: quizData,
      results: view === 'answer-key' ? studentAnswers : null,
      performance: view === 'answer-key' ? {
        score: Object.entries(studentAnswers).filter(([idx, ans]) => ans === quizData[Number(idx)].correct).length,
        total: quizData.length
      } : null
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `distudy_quiz_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasSavedSession = () => {
    const saved = localStorage.getItem('DISTUDY_SESSION');
    if (!saved) return false;
    const session = JSON.parse(saved);
    return session.quizData && session.quizData.length > 0;
  };

  useEffect(() => {
    if (quizData.length > 0 && (view === 'student-quiz' || view === 'answer-key')) {
      saveSession();
    }
  }, [quizData, studentAnswers, currentQIndex, studyPoints, quizStartTime, view, elapsedTime]);

  const generateAdaptiveQuiz = async () => {
    const missedQuestions = quizData.filter((_, idx) => studentAnswers[idx] !== quizData[idx].correct);
    const prompt = `
      The student previously missed these questions: ${JSON.stringify(missedQuestions.map(q => q.question))}.
      Please generate a NEW quiz that specifically targets the concepts in these missed questions to help them mastery the material.
      Keep the same format (JSON array of Question objects).
    `;
    generateQuiz(prompt);
  };
  
  // Professor Modification Chat
  const [profModMsg, setProfModMsg] = useState("");
  const [isModifying, setIsModifying] = useState(false);
  const [collapsedIndices, setCollapsedIndices] = useState<Set<number>>(new Set());

  const toggleCollapse = (idx: number) => {
    setCollapsedIndices(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const adjustQuestions = (amount: number) => {
    setNumQuestions(prev => Math.max(1, prev + amount));
  };

  // ==========================================
  // 1. FILE UPLOAD HANDLER
  // ==========================================
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (files.length === 0) return;

    setIsFileLoading(true);
    const newAttachments: FileAttachment[] = [];

    for (const file of files) {
      try {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = reader.result as string;
            // Extract base64 part
            const base64 = result.split(',')[1];
            resolve(base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        newAttachments.push({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          data: base64Data
        });
      } catch (err) {
        console.error(`Error reading file ${file.name}:`, err);
      }
    }

    setAttachments(prev => [...prev, ...newAttachments]);
    setIsFileLoading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };
  
  
  // ==========================================
  // 2. GEMINI API: GENERATE/MODIFY QUIZ
  // ==========================================
  const getDifficultyDistribution = () => {
    let easy = 0, medium = 0, hard = 0;
    
    if (checklist.simplified) {
      easy = Math.floor(numQuestions * 0.5);
      medium = Math.floor(numQuestions * 0.4);
      hard = numQuestions - easy - medium;
    } else if (checklist.technical) {
      hard = Math.floor(numQuestions * 0.5);
      medium = Math.floor(numQuestions * 0.3);
      easy = numQuestions - hard - medium;
    } else {
      easy = Math.floor(numQuestions * 0.25);
      hard = Math.floor(numQuestions * 0.25);
      medium = numQuestions - easy - hard;
    }

    // Ensure at least 1 of each if count is high enough, otherwise prioritize
    if (numQuestions >= 3) {
      if (easy === 0) { easy = 1; if (medium > 1) medium--; else hard--; }
      if (medium === 0) { medium = 1; if (easy > 1) easy--; else hard--; }
      if (hard === 0) { hard = 1; if (easy > 1) easy--; else medium--; }
    }

    return `${easy} Easy, ${medium} Medium, and ${hard} Hard questions`;
  };

  const generateQuiz = async (modificationPrompt?: string) => {
    if (!contextText.trim() && attachments.length === 0 && !modificationPrompt) return;
    
    if (numQuestions > 200 && !window.confirm("Generating over 200 questions may take a while and might hit token limits. Proceed?")) {
      return;
    }

    if (modificationPrompt) setIsModifying(true);
    else setIsLoading(true);
    
    const distribution = getDifficultyDistribution();

    try {
      const parts: any[] = [
        {
          text: `You are an expert professor's assistant known as "Distudy AI Coach". ${modificationPrompt ? "Modify the current quiz based on the following remediation context: " + modificationPrompt : "Based on the following materials and context, generate a " + numQuestions + "-question adaptive quiz."}
          
          Requirements:
          - Total Questions: ${numQuestions}
          - Distribution: ${distribution}
          - Tone: Professional, academic, and encouraging.
          - Depth: ${checklist.simplified ? "Foundational/Elementary" : (checklist.technical ? "Advanced/Technical" : "University Level")}
          - Style: ${checklist.scenario ? "Scenario-based case studies" : "Direct conceptual questions"}
          - Explanations: ${checklist.explanations ? "In-depth pedagogical reasoning for each answer" : "Concise check-style explanations"}
          - Shuffling: ${checklist.shuffled ? "Ensure the correct answer (A, B, C, or D) varies randomly across questions." : "Always place the best answer first (if requested, but generally vary)."}
          - Formatting: Use standard LaTeX (e.g., $E=mc^2$) for ANY mathematical formulas, scientific notation, or complex symbols.
          
          ${modificationPrompt ? "Remediation Context (Previous mistakes): " + modificationPrompt : ""}

          Format: Return ONLY a valid JSON array of objects. Each object MUST include keys: question, options, correct, explanation, difficulty.`
        }
      ];

      attachments.forEach(att => {
        parts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data
          }
        });
      });

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: { parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.NUMBER },
                difficulty: { type: Type.STRING, enum: ['Easy', 'Medium', 'Hard'] },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correct: { type: Type.STRING },
                explanation: { type: Type.STRING }
              },
              required: ['id', 'difficulty', 'question', 'options', 'correct', 'explanation']
            }
          }
        }
      });

      let responseText = response.text || "";
      if (responseText.startsWith("```")) {
        responseText = responseText.replace(/^```json\n?/, "").replace(/\n?```$/, "");
      }
      
      const parsed = JSON.parse(responseText || "[]");
      if (parsed.length === 0) {
        throw new Error("AI returned an empty quiz. Please check your inputs or try different instructions.");
      }
      setQuizData(parsed);
      setStudentAnswers({});
      setCurrentQIndex(0);
      setElapsedTime(0);
      setQuizStartTime(null);
      if (!modificationPrompt) setView('professor-edit');
      setProfModMsg("");
    } catch (err) {
      console.error("Quiz operation error:", err);
      alert(err instanceof Error ? err.message : "AI was unable to complete the request. Try reducing the question count or refining instructions.");
    } finally {
      setIsLoading(false);
      setIsModifying(false);
    }
  };

  // ==========================================
  // 2. GEMINI API: TUTOR CHAT
  // ==========================================
  const sendChatMessage = async (presetPrompt?: string) => {
    const messageToSend = presetPrompt || userMsg;
    if (!messageToSend.trim() || activeChatQ === null || isAiTyping) return;
    
    const userPart: ChatMessage = { role: 'user', text: messageToSend };
    const newChatLog = [...chatLog, userPart];
    setChatLog(newChatLog);
    setUserMsg("");
    setIsAiTyping(true);

    const question = quizData[activeChatQ];
    
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `
          You are a friendly "Distudy AI Coach" helping a student understand a quiz question.
          
          Context: The student is reviewing their quiz results.
          Question: ${question.question}
          Options: ${question.options.join(", ")}
          Correct Answer: ${question.correct}
          Why it's correct: ${question.explanation}
          
          Student's answer was: ${studentAnswers[activeChatQ] || "No answer provided"}
          User Prompt: ${messageToSend}
          
          If the student asks for a hint, guide them without giving the answer.
          If they are reviewing a wrong answer, explain the logical misconception.
          Respond concisely (under 100 words). Be encouraging.
        `
      });

      setChatLog([...newChatLog, { role: 'model', text: response.text || "I'm having trouble thinking of a response right now." }]);
    } catch (err) {
      console.error("AI Chat error:", err);
    } finally {
      setIsAiTyping(false);
    }
  };

  // ==========================================
  // HELPERS
  // ==========================================
  const startQuiz = () => {
    setStudentAnswers({});
    setCurrentQIndex(0);
    setStudyPoints(0);
    setQuizStartTime(Date.now());
    setView('student-quiz');
  };

  const handleAnswerSelection = (option: string) => {
    const isCorrect = option === quizData[currentQIndex].correct;
    
    setStudentAnswers(prev => ({ ...prev, [currentQIndex]: option }));
    
    if (isCorrect) {
      const difficultyBonus = quizData[currentQIndex].difficulty === 'Hard' ? 30 : (quizData[currentQIndex].difficulty === 'Medium' ? 20 : 10);
      setStudyPoints(prev => prev + difficultyBonus);
    }

    if (currentQIndex + 1 < quizData.length) {
      setCurrentQIndex(prev => prev + 1);
    } else {
      const score = Object.entries({ ...studentAnswers, [currentQIndex]: option }).filter(([idx, ans]) => ans === quizData[Number(idx)].correct).length;
      const missed = quizData.map((_, i) => i).filter(i => (i === currentQIndex ? option : studentAnswers[i]) !== quizData[i].correct);
      saveHistory(score, quizData.length, missed);
      updateGamification(score, quizData.length);
      setView('answer-key');
      window.scrollTo(0, 0);
    }
  };

  // --- RENDERING ---

  return (
    <div className="min-h-screen bg-surface-900 text-text-primary flex flex-col font-sans overflow-x-hidden">
      {/* Top Header Navigation */}
      <header className="flex flex-col md:flex-row justify-between items-center px-10 py-5 brutalist-border bg-surface-900 z-50">
        <div className="flex items-center space-x-3 mb-6 md:mb-0 cursor-pointer" onClick={() => setView('professor-upload')}>
          <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
            <span className="text-white font-black text-xl">A</span>
          </div>
          <span className="text-2xl font-black tracking-tighter uppercase">Distudy</span>
        </div>
        <nav className="flex space-x-8 text-[11px] font-bold uppercase tracking-widest overflow-x-auto pb-4 md:pb-0 scrollbar-hide">
          <a 
            href="#" 
            onClick={() => setView('professor-upload')}
            className={`transition-opacity pb-1 ${view === 'professor-upload' ? 'text-primary border-b border-primary' : 'opacity-40 hover:opacity-100'}`}
          >
            01. Upload
          </a>
          <a 
            href="#" 
            onClick={() => quizData.length > 0 && setView('professor-edit')}
            className={`transition-opacity pb-1 ${view === 'professor-edit' ? 'text-primary border-b border-primary' : 'opacity-40 hover:opacity-100'}`}
          >
            02. Edit
          </a>
          <a 
            href="#" 
            onClick={() => quizData.length > 0 && startQuiz()}
            className={`transition-opacity pb-1 ${view === 'student-quiz' ? 'text-primary border-b border-primary' : 'opacity-40 hover:opacity-100'}`}
          >
            03. Preview
          </a>
          <a 
            href="#" 
            onClick={() => view === 'answer-key' && setView('answer-key')}
            className={`transition-opacity pb-1 ${view === 'answer-key' ? 'text-primary border-b border-primary' : 'opacity-40 hover:opacity-100'}`}
          >
            04. Results
          </a>
        </nav>
      </header>

      <main className="flex-1 flex flex-col md:flex-row min-h-0">
        <AnimatePresence mode="wait">
          
          {/* VIEW 1: PROFESSOR UPLOAD */}
          {view === 'professor-upload' && (
            <motion.div 
              key="upload"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col md:flex-row"
            >
              <section className="w-full md:w-5/12 lg:w-1/3 p-6 flex flex-col justify-between bg-surface-900 border-r border-surface-700 overflow-y-auto">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-8">
                    <div className="w-6 h-6 bg-primary rounded shadow-lg shadow-primary/20 flex items-center justify-center">
                      <Zap className="w-3 h-3 text-white" />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-primary">Distudy Mastery Hub</span>
                  </div>
                  
                  <h1 className="text-5xl md:text-6xl lg:text-[72px] bold-heading mb-6 leading-[0.9]">
                    Master<br/><span className="text-primary">Distudy</span>
                  </h1>
                  <p className="text-xs md:text-sm text-text-secondary leading-relaxed max-w-[280px] mb-8 font-medium">
                    Convert lecture transcripts and documents into high-precision adaptive quizzes.
                  </p>

                  <div className="flex flex-col gap-4 mb-4">
                    {hasSavedSession() && (
                      <button 
                        onClick={resumeSession}
                        className="w-full py-5 bg-primary rounded-xl text-white flex items-center justify-center gap-4 hover:bg-primary-dark transition-all group shadow-xl shadow-primary/20"
                      >
                        <Trophy className="w-5 h-5 group-hover:scale-110 transition-transform" />
                        <div className="flex flex-col items-start leading-tight">
                          <span className="text-xs font-black uppercase tracking-wider">Resume Active Session</span>
                          <span className="text-[10px] opacity-60">Restore your last module session</span>
                        </div>
                      </button>
                    )}

                    <div className="flex items-center justify-between p-6 bg-surface-800 rounded-2xl border border-surface-700">
                      <div className="flex flex-col">
                        <span className="label-wide text-primary mb-1">Quest Count</span>
                        <div className="flex items-center gap-4">
                          <span className="text-4xl font-black">{numQuestions}</span>
                          <div className="flex gap-1 flex-wrap">
                            {[-5, -1, 1, 5].map(val => (
                              <button 
                                key={val}
                                onClick={() => adjustQuestions(val)}
                                className={`w-8 h-8 flex items-center justify-center text-[10px] font-black rounded-lg border transition-all ${val > 0 ? 'bg-primary/10 border-primary/20 text-primary' : 'bg-surface-700 border-surface-600 text-text-secondary'}`}
                              >
                                {val > 0 ? `+${val}` : val}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { key: 'explanations', label: 'In-Depth Info' },
                        { key: 'technical', label: 'Technical' },
                        { key: 'simplified', label: 'Foundation' },
                        { key: 'scenario', label: 'Scenario' }
                      ].map(opt => (
                        <button
                          key={opt.key}
                          onClick={() => setChecklist(prev => ({ ...prev, [opt.key]: !prev[opt.key as keyof typeof prev] }))}
                          className={`p-4 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-between transition-all border ${
                            checklist[opt.key as keyof typeof checklist] 
                            ? 'bg-primary border-primary text-white shadow-lg shadow-primary/10' 
                            : 'bg-surface-800 border-surface-700 text-text-secondary opacity-60'
                          }`}
                        >
                          {opt.label}
                          <Check className={`w-3 h-3 ${checklist[opt.key as keyof typeof checklist] ? 'opacity-100' : 'opacity-0'}`} />
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input 
                        type="file" 
                        ref={fileInputRef} 
                        onChange={handleFileUpload} 
                        className="hidden" 
                        multiple
                        accept=".pdf,.doc,.docx,.txt,.md"
                      />
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 py-5 bg-surface-800 border border-surface-700 rounded-xl flex items-center justify-center gap-3 text-[10px] font-black uppercase tracking-widest hover:border-primary transition-all"
                      >
                        <Upload className={`w-4 h-4 text-primary ${isFileLoading ? 'animate-bounce' : ''}`} />
                        {isFileLoading ? 'Loading...' : 'Inject Files'}
                      </button>
                      {(contextText || attachments.length > 0) && (
                        <button 
                          onClick={() => {
                            setContextText("");
                            setAttachments([]);
                          }}
                          className="px-6 py-5 bg-surface-800 border border-surface-700 rounded-xl text-[10px] font-black uppercase hover:text-accent transition-all"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {attachments.map((att, i) => (
                          <div key={i} className="flex items-center gap-2 bg-primary/5 border border-primary/20 px-3 py-2 rounded-lg">
                            <span className="text-[9px] font-bold text-primary truncate max-w-[120px]">{att.name}</span>
                            <button 
                              onClick={() => removeAttachment(i)}
                              className="text-primary hover:text-accent transition-colors"
                            >
                              <XCircle className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  
                  <div className="relative">
                    <textarea 
                      className="w-full h-48 bg-surface-800/50 border border-surface-700 rounded-2xl p-6 text-sm font-medium focus:outline-none focus:border-primary resize-none transition-all placeholder:text-text-secondary/20"
                      placeholder="Input context raw data..."
                      value={contextText}
                      onChange={(e) => setContextText(e.target.value)}
                    />
                  </div>
                </div>

                <div className="mt-8">
                  {progressHistory.length > 0 && (
                    <div className="mb-6 p-4 bg-primary/5 rounded-xl border border-primary/10">
                      <div className="label-wide text-primary mb-3 opacity-40">Previous Mastery Records</div>
                      <div className="space-y-2">
                        {progressHistory.slice(0, 3).map((h, i) => (
                          <div key={i} className="flex justify-between items-center text-[10px] font-black uppercase opacity-60">
                            <span>{new Date(h.date).toLocaleDateString()}</span>
                            <span>{h.score}/{h.total} Correct</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button 
                    onClick={() => generateQuiz()}
                    disabled={isLoading || (!contextText.trim() && attachments.length === 0)}
                    className={`w-full py-6 rounded-2xl font-black uppercase text-sm tracking-widest transition-all relative overflow-hidden shadow-2xl ${
                      isLoading || (!contextText.trim() && attachments.length === 0)
                      ? 'bg-surface-800 text-text-secondary/20 cursor-not-allowed'
                      : 'bg-primary text-white hover:bg-primary-dark shadow-primary/30'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-3">
                      {isLoading && <RefreshCw className="w-5 h-5 animate-spin" />}
                      <span>{isLoading ? 'Processing Neural Data...' : 'Generate AI Module'}</span>
                    </div>
                  </button>
                </div>
              </section>

              <section className="hidden xl:flex flex-col w-1/3 bg-surface-900 border-l border-surface-700 p-8 overflow-y-auto">
                <div className="mb-10">
                  <div className="flex items-center gap-3 mb-6">
                    <Trophy className="w-5 h-5 text-primary" />
                    <h3 className="text-xl font-black uppercase tracking-widest">Mastery Hub</h3>
                  </div>
                  
                  {/* Streak and Current Tokens */}
                  <div className="grid grid-cols-2 gap-4 mb-8">
                    <div className="bg-surface-800 p-6 rounded-2xl border border-surface-700 flex flex-col items-center">
                      <div className="w-10 h-10 bg-accent/10 rounded-full flex items-center justify-center mb-3">
                        <Zap className="w-5 h-5 text-accent" />
                      </div>
                      <span className="text-3xl font-black">{streak}</span>
                      <span className="text-[10px] font-black uppercase tracking-widest opacity-40">Study Streak</span>
                    </div>
                    <div className="bg-surface-800 p-6 rounded-2xl border border-surface-700 flex flex-col items-center">
                      <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center mb-3">
                        <GraduationCap className="w-5 h-5 text-primary" />
                      </div>
                      <span className="text-3xl font-black">{studyPoints}</span>
                      <span className="text-[10px] font-black uppercase tracking-widest opacity-40">DIS Points</span>
                    </div>
                  </div>

                  {/* Leaderboard */}
                  <div className="bg-surface-800 p-6 rounded-2xl border border-surface-700 mb-8">
                    <div className="label-wide text-primary mb-6">Global Ranking</div>
                    <div className="space-y-4">
                      {leaderboard.map((user, i) => (
                        <div key={i} className={`flex items-center justify-between p-3 rounded-xl ${user.name.includes("You") ? 'bg-primary/20 border border-primary/30' : 'bg-surface-900/50'}`}>
                          <div className="flex items-center gap-4">
                            <span className="text-xs font-black opacity-30">#{i + 1}</span>
                            <span className={`text-sm font-bold ${user.name.includes("You") ? 'text-primary' : 'text-text-secondary'}`}>{user.name}</span>
                          </div>
                          <span className="text-xs font-black">{user.score}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Badges Section */}
                  <div className="bg-surface-800 p-6 rounded-2xl border border-surface-700">
                    <div className="label-wide text-primary mb-6">Unlocked Badges</div>
                    {badges.length === 0 ? (
                      <div className="text-center py-6 opacity-30 text-xs font-bold italic">
                        Complete your first module to earn badges
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-3">
                        {badges.map((badge, i) => (
                          <div key={i} className="flex items-center gap-2 bg-primary/10 border border-primary/20 px-4 py-2 rounded-full">
                            <Check className="w-3 h-3 text-primary" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-primary">{badge}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-auto pt-8 border-t border-surface-700 text-center opacity-30">
                  <div className="text-[10px] font-black uppercase tracking-[0.4em]">Precision through Intelligence</div>
                </div>
              </section>
            </motion.div>
          )}

          {/* VIEW 2: PROFESSOR EDITOR */}
          {view === 'professor-edit' && (
            <motion.div 
              key="edit"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col md:flex-row overflow-hidden"
            >
              <div className="flex-1 flex flex-col p-6 md:p-14 bg-surface-900 overflow-y-auto">
                <div className="mb-12 flex flex-col xl:flex-row justify-between items-start xl:items-end gap-6 max-w-4xl mx-auto w-full">
                  <div>
                    <div className="label-wide mb-2 text-primary">Preview Module</div>
                    <h2 className="text-4xl md:text-5xl bold-heading">Review <span className="opacity-30">Draft</span></h2>
                  </div>
                  <button 
                    onClick={startQuiz}
                    className="bg-primary text-white border-2 border-primary px-10 py-5 rounded-2xl font-black uppercase text-sm tracking-widest hover:bg-white hover:text-primary transition-all shadow-2xl shadow-primary/20"
                  >
                    Start Student Preview
                  </button>
                </div>

                <div className="grid gap-8 max-w-4xl mx-auto w-full">
                  {quizData.map((q, idx) => (
                    <div key={idx} className="bg-surface-800 p-6 md:p-8 rounded-2xl border border-surface-700 flex flex-col gap-6 group transition-all hover:border-primary/50">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3 cursor-pointer" onClick={() => toggleCollapse(idx)}>
                          <span className={`text-[10px] font-black px-2 py-1 rounded uppercase tracking-wider ${
                            q.difficulty === 'Easy' ? 'bg-green-500/10 text-green-500' : 
                            q.difficulty === 'Medium' ? 'bg-blue-500/10 text-blue-500' : 'bg-red-500/10 text-red-500'
                          }`}>
                            {q.difficulty}
                          </span>
                          <span className="text-text-secondary text-[10px] font-bold uppercase tracking-widest italic">Question {idx + 1} of {quizData.length}</span>
                        </div>
                        <button 
                          onClick={() => toggleCollapse(idx)}
                          className="text-text-secondary hover:text-primary transition-colors"
                        >
                          <ChevronRight className={`w-4 h-4 transition-transform ${collapsedIndices.has(idx) ? 'rotate-90' : '-rotate-90'}`} />
                        </button>
                      </div>

                      <AnimatePresence initial={false}>
                        {!collapsedIndices.has(idx) && (
                          <motion.div 
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="flex flex-col gap-6 overflow-hidden"
                          >
                            <AutoResizeTextarea 
                              className="text-xl md:text-2xl font-bold bg-transparent outline-none focus:text-primary transition-colors resize-none overflow-hidden min-h-[4rem]"
                              rows={2}
                              value={q.question}
                              onChange={(val) => {
                                const updated = [...quizData];
                                updated[idx].question = val;
                                setQuizData(updated);
                              }}
                            />

                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                              {q.options.map((opt, oIdx) => (
                                <div key={oIdx} className="relative flex items-center">
                                  <span className="absolute left-4 top-4 text-[10px] font-black text-text-secondary/30">{String.fromCharCode(65 + oIdx)}</span>
                                  <AutoResizeTextarea 
                                    rows={1}
                                    className={`w-full bg-surface-700/50 rounded-xl border p-4 pl-10 text-sm font-bold outline-none transition-all resize-none shadow-inner ${
                                      opt === q.correct ? 'border-primary bg-primary/5' : 'border-surface-600 focus:border-text-secondary'
                                    }`}
                                    value={opt}
                                    onChange={(val) => {
                                      const updated = [...quizData];
                                      updated[idx].options[oIdx] = val;
                                      setQuizData(updated);
                                    }}
                                  />
                                </div>
                              ))}
                            </div>

                            <div className="mt-2">
                              <div className="label-wide text-primary/40 mb-2">Pedagogical Rationale</div>
                              <AutoResizeTextarea 
                                className="w-full bg-surface-700 rounded-xl border border-surface-600 p-4 text-xs font-medium italic text-text-secondary focus:text-white outline-none focus:border-primary transition-all resize-none overflow-hidden"
                                value={q.explanation}
                                onChange={(val) => {
                                  const updated = [...quizData];
                                  updated[idx].explanation = val;
                                  setQuizData(updated);
                                }}
                              />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  ))}
                </div>
              </div>

              {/* PROFESSOR MODIFICATION CHAT */}
              <div className="w-full md:w-80 border-l border-surface-700 p-6 md:p-8 bg-surface-900 flex flex-col gap-6">
                <div className="flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-primary" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-primary">Revision Hub</span>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed font-bold">
                  Ask Distudy to refine the content based on your specific requirements.
                </p>
                <textarea 
                  className="w-full h-48 bg-surface-800 brutalist-border rounded-xl p-4 text-xs font-bold outline-none focus:border-primary resize-none transition-all placeholder:opacity-20"
                  placeholder="e.g. 'Integrate more scenarios', 'Increase mathematical rigor'..."
                  value={profModMsg}
                  onChange={(e) => setProfModMsg(e.target.value)}
                />
                <button 
                  onClick={() => generateQuiz(profModMsg)}
                  disabled={isModifying || !profModMsg.trim()}
                  className={`w-full py-5 rounded-xl font-black uppercase text-[10px] tracking-widest transition-all shadow-xl flex items-center justify-center gap-2 ${
                    isModifying || !profModMsg.trim() 
                    ? 'bg-surface-700 text-text-secondary/40 shadow-none' 
                    : 'bg-primary text-white hover:bg-primary-dark shadow-primary/20'
                  }`}
                >
                  {isModifying && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>{isModifying ? 'Recalculating...' : 'Apply Revision'}</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* VIEW 3: STUDENT QUIZ */}
          {view === 'student-quiz' && quizData.length > 0 && (
            <motion.div 
              key="quiz"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex-1 bg-surface-900 flex items-center justify-center p-6"
            >
              <div className="w-full max-w-2xl">
                <div className="mb-8 flex justify-between items-end border-b border-surface-700 pb-6">
                  <div>
                    <div className="label-wide mb-1 text-primary">Session Active</div>
                    <h2 className="text-4xl bold-heading leading-tight">Concept <br /><span className="text-primary">Extraction</span></h2>
                  </div>
                  <div className="text-right">
                    <div className="label-wide text-primary">Redeemable Points</div>
                    <div className="text-3xl font-black">{studyPoints} <span className="text-[10px] opacity-40">DIS</span></div>
                  </div>
                </div>

                  <div className="bg-surface-800 p-6 md:p-12 brutalist-border rounded-3xl relative group shadow-2xl shadow-black/40">
                    <div className="mb-6 flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <span className={`text-[10px] font-black px-3 py-1.5 rounded-full uppercase tracking-wider ${
                          quizData[currentQIndex].difficulty === 'Easy' ? 'bg-green-500/10 text-green-500' : 
                          quizData[currentQIndex].difficulty === 'Medium' ? 'bg-blue-500/10 text-blue-500' : 'bg-red-500/10 text-red-500'
                        }`}>
                          {quizData[currentQIndex].difficulty}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2 text-primary">
                        <div className="w-2 h-2 bg-primary rounded-full animate-pulse" />
                        <span className="text-sm font-black font-mono">{formatTime(elapsedTime)}</span>
                      </div>
                    </div>

                    <div className="absolute top-0 right-0 p-4 opacity-[0.03] font-black text-[60px] md:text-[140px] leading-none pointer-events-none select-none">
                      {currentQIndex + 1}
                    </div>

                    <h3 className="text-2xl md:text-3xl font-bold leading-tight mb-8 md:mb-12 max-w-lg">
                      <FormattedText text={quizData[currentQIndex].question} />
                    </h3>

                  <div className="grid gap-4">
                    {quizData[currentQIndex].options.map((opt, i) => (
                      <button 
                        key={i}
                        onClick={() => handleAnswerSelection(opt)}
                        className="flex items-center space-x-4 border border-surface-700 bg-surface-900/50 p-4 md:p-6 text-left hover:bg-primary/5 hover:border-primary transition-all group/btn rounded-2xl"
                      >
                        <span className="w-10 h-10 shrink-0 border border-surface-700 rounded-lg flex items-center justify-center text-sm font-black group-hover/btn:bg-primary group-hover/btn:text-white transition-colors">
                          {String.fromCharCode(65 + i)}
                        </span>
                        <span className="text-base md:text-lg font-bold group-hover/btn:translate-x-1 transition-transform">
                          <FormattedText text={opt} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-8 flex gap-2">
                  {quizData.map((_, i) => (
                    <div 
                      key={i} 
                      className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                        i === currentQIndex ? 'bg-primary scale-x-105' : (i < currentQIndex ? 'bg-primary/40' : 'bg-surface-700')
                      }`}
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* VIEW 4: ANSWER KEY & AI TUTOR */}
          {view === 'answer-key' && (
            <motion.div 
              key="results"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 flex flex-col md:flex-row bg-surface-900"
            >
              {/* Results Scroller */}
              <section className="w-full md:w-2/3 p-6 md:p-14 overflow-y-auto">
                <div className="mb-12 flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-surface-700 pb-10 gap-6">
                  <div>
                    <h2 className="text-4xl md:text-6xl bold-heading leading-tight flex flex-col">
                      Analysis <span className="text-text-secondary opacity-30 italic">Complete</span>
                    </h2>
                    <div className="flex flex-wrap gap-2 mt-6">
                       <button onClick={downloadQuiz} className="flex items-center gap-2 px-5 py-3 bg-surface-800 border border-surface-700 rounded-xl text-[10px] font-black uppercase hover:bg-surface-700 transition-all shadow-xl">
                         <Download className="w-3 h-3 text-primary" /> Save Artifact
                       </button>
                       <button onClick={generateAdaptiveQuiz} className="flex items-center gap-2 px-5 py-3 bg-primary/10 border border-primary/30 rounded-xl text-[10px] font-black uppercase hover:bg-primary hover:text-white transition-all text-primary shadow-xl">
                         <RefreshCw className="w-3 h-3" /> Adaptive Remediation
                       </button>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="label-wide text-primary">Points Earned</div>
                    <div className="text-4xl md:text-5xl font-black text-primary">
                      {studyPoints} <span className="text-sm opacity-40">DIS</span>
                    </div>
                    <p className="text-[10px] uppercase font-bold opacity-30 mt-2">Redeem for GrubHub & Discounts soon</p>
                  </div>
                </div>

                <div className="space-y-6 pb-20">
                  {quizData.map((q, idx) => {
                    const isCorrect = studentAnswers[idx] === q.correct;
                    const isActive = activeChatQ === idx;
                    
                    return (
                      <div 
                        key={idx} 
                        className={`p-8 rounded-3xl border transition-all ${
                          isActive ? 'bg-surface-800 border-primary ring-1 ring-primary/20 shadow-2xl' : 'bg-surface-800 border-surface-700 opacity-90'
                        }`}
                      >
                         <div className="flex items-center justify-between mb-6">
                          <div className="flex items-center space-x-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs ${isCorrect ? 'bg-green-500/10 text-green-500' : 'bg-accent/10 text-accent'}`}>
                              {idx + 1}
                            </div>
                            <span className={`text-[10px] font-black uppercase tracking-widest ${isCorrect ? 'text-green-500' : 'text-accent'}`}>{isCorrect ? 'Logic Verified' : 'Neural Conflict'}</span>
                          </div>
                          <button 
                            onClick={() => {
                              setActiveChatQ(idx);
                              setChatLog([{ role: 'model', text: `Analyzing Question ${idx + 1}. Concept: ${q.question.slice(0, 30)}... How can I assist your understanding?` }]);
                            }}
                            className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                              isActive ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-surface-700 text-text-secondary hover:bg-surface-600'
                            }`}
                          >
                            Analyze
                          </button>
                        </div>
                        
                        <h4 className="text-2xl font-bold mb-6 max-w-lg leading-snug">
                          <FormattedText text={q.question} />
                        </h4>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className={`p-5 rounded-2xl border ${isCorrect ? 'border-green-500/30' : 'border-red-500/30'} flex flex-col bg-surface-900/40`}>
                            <span className="text-[9px] font-black uppercase tracking-widest opacity-40 mb-2">Submitted Logic</span>
                            <span className="font-bold text-sm">
                              <FormattedText text={studentAnswers[idx] || "No Data"} />
                            </span>
                          </div>
                          <div className="p-5 rounded-2xl border border-primary/30 flex flex-col bg-primary/5">
                            <span className="text-[9px] font-black uppercase tracking-widest text-primary mb-2">Distudy Benchmark</span>
                            <span className="font-bold text-sm">
                              <FormattedText text={q.correct} />
                            </span>
                          </div>
                        </div>

                        {isActive && (
                          <motion.div 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="mt-8 p-6 bg-primary/5 border-l-4 border-primary rounded-r-xl italic text-sm text-text-primary leading-relaxed"
                          >
                            <FormattedText text={q.explanation} />
                          </motion.div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* AI CHAT AS STICKY ELEMENT */}
              <section className="w-full md:w-1/3 border-l border-surface-700 p-4 md:p-6 flex flex-col bg-surface-800/50 backdrop-blur-xl relative md:sticky md:top-0 h-auto md:h-[calc(100vh-120px)] self-start">
                <div className="mb-10 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-3 h-3 bg-primary animate-pulse"></div>
                    <h3 className="text-lg font-black uppercase tracking-tighter">Distudy <span className="text-primary">AI Coach</span></h3>
                  </div>
                  {activeChatQ !== null && (
                    <button 
                      onClick={() => {
                        localStorage.removeItem('DISTUDY_SESSION');
                        window.location.reload();
                      }}
                      className="text-[9px] font-black uppercase tracking-widest opacity-20 hover:opacity-100 transition-opacity"
                    >
                      Clear Session
                    </button>
                  )}
                </div>

                <div className="flex-1 flex flex-col min-h-0">
                  <div 
                    ref={scrollContainerRef}
                    onScroll={handleScroll}
                    className="flex-1 overflow-y-auto space-y-6 pr-2 mb-6 scrollbar-thin"
                  >
                    {activeChatQ === null ? (
                      <div className="h-full flex flex-col items-center justify-center text-center">
                        <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-6">
                          <BrainCircuit className="w-10 h-10 text-primary opacity-40" />
                        </div>
                        <h4 className="text-lg font-black uppercase tracking-widest mb-2 text-primary">Distudy Intelligence</h4>
                        <p className="text-xs text-text-secondary max-w-[200px] leading-relaxed italic">
                          Select a question to begin a contextual conceptual breakdown and earn redeemable points.
                        </p>
                      </div>
                    ) : (
                      <>
                        {chatLog.map((chat, i) => (
                          <div key={i} className={`flex flex-col ${chat.role === 'user' ? 'items-end' : 'items-start'}`}>
                            <div className={`p-5 text-sm font-bold leading-relaxed ${
                              chat.role === 'user' 
                              ? 'bg-primary text-white font-bold rounded-2xl' 
                              : 'bg-surface-700 text-white rounded-2xl shadow-xl shadow-black/20'
                            }`}>
                              <FormattedText text={chat.text} />
                            </div>
                            <span className="text-[9px] font-black uppercase tracking-widest mt-2 opacity-40">{chat.role === 'user' ? 'Scholar' : 'Distudy Coach'}</span>
                          </div>
                        ))}
                        {isAiTyping && (
                          <div className="flex flex-col items-start gap-2">
                            <div className="bg-surface-700 text-white p-5 rounded-2xl italic text-xs font-bold flex items-center gap-2">
                              <span className="w-1 h-1 bg-primary rounded-full animate-bounce" />
                              <span className="w-1 h-1 bg-primary rounded-full animate-bounce [animation-delay:0.2s]" />
                              <span className="w-1 h-1 bg-primary rounded-full animate-bounce [animation-delay:0.4s]" />
                              Synthesizing Analysis...
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {showJumpToPresent && (
                    <button 
                      onClick={jumpToBottom}
                      className="absolute bottom-32 left-1/2 -translate-x-1/2 bg-primary text-white px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest shadow-2xl flex items-center gap-2 z-20 hover:scale-105 transition-transform"
                    >
                      <ArrowDown className="w-3 h-3" />
                      Jump to Latest
                    </button>
                  )}

                  {activeChatQ !== null && (
                    <div className="flex flex-wrap gap-2 mb-4">
                      {[
                        "Why is this correct?",
                        "Hint please",
                        "Show related topic",
                        "Brief summary"
                      ].map(preset => (
                        <button 
                          key={preset}
                          onClick={() => sendChatMessage(preset)}
                          disabled={isAiTyping}
                          className="px-3 py-2 border border-surface-700 rounded-lg text-[9px] font-black uppercase tracking-tighter hover:bg-primary hover:text-white transition-all disabled:opacity-20"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto">
                    <div className="relative">
                      <input 
                        className="w-full bg-surface-700 border border-surface-600 p-5 pr-14 text-sm font-bold outline-none focus:border-primary transition-all rounded-xl placeholder:text-text-secondary/30"
                        placeholder={activeChatQ === null ? "Inactive..." : "Consult Distudy..."}
                        value={userMsg}
                        disabled={activeChatQ === null}
                        onChange={(e) => setUserMsg(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && sendChatMessage()}
                      />
                      <button 
                        onClick={() => sendChatMessage()}
                        disabled={activeChatQ === null || !userMsg.trim()}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 bg-primary text-white rounded-lg flex items-center justify-center hover:bg-primary-dark transition-all disabled:opacity-20"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Bottom Status Bar */}
      <footer className="bg-surface-900 border-t border-surface-700 text-text-secondary px-10 py-4 flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex space-x-6 items-center">
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 bg-primary rounded-full animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.8)]"></div>
            <span className="text-[10px] font-black uppercase tracking-widest text-primary">Distudy Engine Ready</span>
          </div>
          <div className="text-[10px] font-bold opacity-40 uppercase tracking-widest hidden sm:block">Connection: Encrypted & Secure</div>
        </div>
        <div className="text-[10px] font-black uppercase tracking-widest text-center opacity-40">
          Build v2.4.1 — <span className="italic">Excellence is an iterative process</span>
        </div>
      </footer>
    </div>
  );
}
