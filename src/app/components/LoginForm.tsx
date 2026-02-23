"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { checkPassword, setLoggedIn } from "@/lib/auth";

export default function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    if (!password.trim()) {
      setError("비밀번호를 입력하세요.");
      setLoading(false);
      return;
    }
    if (checkPassword(password)) {
      setLoggedIn(true);
      router.push("/main");
      router.refresh();
      return;
    }
    setError("비밀번호가 올바르지 않습니다.");
    setLoading(false);
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
      <h1 className="mb-2 text-xl font-semibold text-zinc-900 dark:text-zinc-100">
        관리자 로그인
      </h1>
      <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
        비밀번호를 입력하세요.
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="비밀번호"
          className="rounded-lg border border-zinc-300 bg-white px-4 py-3 text-zinc-900 placeholder-zinc-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder-zinc-500"
          autoFocus
          disabled={loading}
        />
        {error && (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-blue-600 px-4 py-3 font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "확인 중..." : "로그인"}
        </button>
      </form>
    </div>
  );
}
