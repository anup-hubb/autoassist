import React from 'react';
import { Link } from 'react-router-dom';

export function Brand() {
  return <Link to="/" className="brand" aria-label="AutoAssist home">
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" rx="11" fill="currentColor" />
      <path d="M10 25 17.5 10h3L28 25h-5l-1.2-3h-7.6L13 25zm6-7h4l-2-4.5z" fill="#102a2b" />
    </svg>
    <span>Auto<strong>Assist</strong></span>
  </Link>;
}

export function GarageScene() {
  return (
    <div className="garage-scene" aria-hidden="true">
      <div className="scene-grid" />
      <div className="scene-glow" />
      <div className="scene-platform" />
      <svg className="scene-car" viewBox="0 0 520 310" fill="none">
        <defs>
          <linearGradient id="body-paint" x1="72" y1="112" x2="401" y2="244" gradientUnits="userSpaceOnUse">
            <stop stopColor="#72e9cb" /><stop offset=".46" stopColor="#3d9d9a" /><stop offset="1" stopColor="#143945" />
          </linearGradient>
          <linearGradient id="glass-paint" x1="180" y1="85" x2="307" y2="143" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4b7f9b" /><stop offset="1" stopColor="#10283b" />
          </linearGradient>
        </defs>
        <ellipse cx="260" cy="231" rx="206" ry="34" fill="#09131f" opacity=".68" />
        <path d="M52 195 66 167l50-33 55-49c18-15 41-21 70-19l62 5c22 2 43 12 63 29l37 31 47 17 17 26-3 34-32 19-339 1-38-15z" fill="url(#body-paint)" stroke="#80c4c4" strokeWidth="2" />
        <path d="m132 138 54-47c14-10 35-14 55-13l55 6c20 2 35 9 53 24l31 30-153 10z" fill="url(#glass-paint)" stroke="#8bc6cf" />
        <path d="m249 81-18 67m70-64 31 61M67 169l161 1 157-28m-154 29-6 44m241-34-29 16-47 4" stroke="#b0f6e3" strokeOpacity=".47" strokeWidth="2" />
        <path d="m59 181 26 4-10 10-20-3m399-30-18 9-47 4 13-12 45-6" fill="#c9fbec" />
        <path d="m387 196 45-3 20-13-2 12-20 14-43 6zM58 202l25 10 6 10-32-10z" fill="#122937" />
        <path d="M159 221h167" stroke="#142b37" strokeWidth="10" strokeLinecap="round" />
        <g fill="#142333" stroke="#73aeb3" strokeWidth="2">
          <circle cx="129" cy="216" r="37" /><circle cx="360" cy="216" r="37" />
        </g>
        <g fill="#254555" stroke="#91b6c1" strokeWidth="2">
          <circle cx="129" cy="216" r="22" /><circle cx="360" cy="216" r="22" />
        </g>
        <path d="M129 198v36m-17-18h34m214-18v36m-17-18h34" stroke="#a5d5d7" strokeWidth="2" />
        <path d="M232 165h22m80-12 19-2" stroke="#c6fae8" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="scene-label scene-label-top"><span className="signal" /> WORKSHOP / 01</span>
      <span className="scene-label scene-label-bottom">AUTOASSIST <b> / </b> SERVICE BAY</span>
    </div>
  );
}
