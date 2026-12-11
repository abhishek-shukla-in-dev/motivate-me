import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../app/appContext'
import type { AppNotification } from '../data/types'
import { formatRelativeTime } from '../domain/notifications'
import { ConfirmButton } from './ConfirmButton'

/** Header bell icon with an unread badge and dropdown notification center. */
export function NotificationBell() {
  const {
    notifications,
    unreadCount,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
  } = useApp()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    function handleMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function handleToggle() {
    const next = !open
    setOpen(next)
    if (next) void refreshNotifications()
  }

  function handleOpenItem(item: AppNotification) {
    if (!item.readAt) void markNotificationRead(item.id)
    setOpen(false)
    if (item.href) navigate(item.href)
  }

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount)
  const bellLabel = unreadCount > 0 ? `Notifications, ${badgeText} unread` : 'Notifications'

  return (
    <div ref={containerRef} className="sm:relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        aria-label={bellLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="notifications-panel"
        className="relative inline-flex items-center justify-center rounded-xl bg-white px-3 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 py-0.5 text-xs font-semibold leading-none text-white"
          >
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notifications-panel"
          role="dialog"
          aria-label="Notifications"
          className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-200 sm:inset-x-auto sm:right-0 sm:w-96 sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
              {unreadCount > 0 && <span className="text-xs font-medium text-indigo-700">{unreadCount} unread</span>}
            </div>
            {(unreadCount > 0 || notifications.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    Mark all read
                  </button>
                )}
                {notifications.length > 0 && (
                  <ConfirmButton
                    label="Clear all"
                    confirmLabel="Yes, clear all"
                    onConfirm={() => clearNotifications()}
                  />
                )}
              </div>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-800">You&apos;re all caught up.</p>
              <p className="mt-1 text-xs text-slate-600">
                Completed steps, goals, challenges, and buddy cheers will appear here.
              </p>
            </div>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {notifications.map((item) => {
                const unread = item.readAt === null
                return (
                  <li
                    key={item.id}
                    className={`flex items-start justify-between gap-2 px-4 py-3 ${unread ? 'bg-indigo-50/70' : 'bg-white'}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenItem(item)}
                      className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                    >
                      <span className="flex items-center gap-2">
                        {unread && (
                          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-indigo-600" />
                        )}
                        <span className="text-sm font-medium text-slate-900">{item.title}</span>
                      </span>
                      {item.body && <span className="mt-0.5 block text-xs text-slate-700">{item.body}</span>}
                      <span className="mt-1 block text-xs text-slate-600">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </button>
                    {unread && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(item.id)}
                        aria-label={`Mark read: ${item.title}`}
                        className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                      >
                        Mark read
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
