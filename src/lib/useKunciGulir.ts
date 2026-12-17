"use client";

// Kunci gulir halaman selama modal/dialog terbuka, agar menggulir di HP tidak
// ikut menggeser halaman di belakang modal.
//
// overflow:hidden saja TIDAK cukup di browser HP (gulir sentuh iOS/Android dan
// emulasi mobile tetap menggeser halaman), jadi body "dibekukan" dengan
// position:fixed di posisi gulir saat ini, lalu dikembalikan ke posisi yang
// sama ketika modal terakhir ditutup. Aman untuk modal bertumpuk (dihitung).
import { useEffect } from "react";

let jumlahKunci = 0;
let posisiY = 0;
let gayaAwal: { htmlOverflow: string; position: string; top: string; left: string; right: string; width: string } | null = null;

function kunci() {
  const html = document.documentElement;
  const body = document.body;
  posisiY = window.scrollY;
  gayaAwal = {
    htmlOverflow: html.style.overflow,
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
  };
  html.style.overflow = "hidden";
  body.style.position = "fixed";
  body.style.top = `-${posisiY}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
}

function buka() {
  const html = document.documentElement;
  const body = document.body;
  if (gayaAwal) {
    html.style.overflow = gayaAwal.htmlOverflow;
    body.style.position = gayaAwal.position;
    body.style.top = gayaAwal.top;
    body.style.left = gayaAwal.left;
    body.style.right = gayaAwal.right;
    body.style.width = gayaAwal.width;
  }
  gayaAwal = null;
  window.scrollTo({ top: posisiY, behavior: "instant" as ScrollBehavior });
}

export function useKunciGulir(aktif: boolean) {
  useEffect(() => {
    if (!aktif) return;
    if (jumlahKunci === 0) kunci();
    jumlahKunci++;
    return () => {
      jumlahKunci = Math.max(0, jumlahKunci - 1);
      if (jumlahKunci === 0) buka();
    };
  }, [aktif]);
}
