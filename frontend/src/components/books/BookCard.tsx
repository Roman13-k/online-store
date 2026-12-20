"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, addToast } from "@heroui/react";
import { Star } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import type { BookCard as Book } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
import { errorCode, errorMessage, useCartQuery, useMeQuery, useSetCartItemMutation } from "@/store/api";

export function Cover({ src, title, className = "" }: { src: string | null; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={!src || failed ? "/img/books/book.png" : src}
      alt={title}
      onError={() => setFailed(true)}
      className={`object-contain bg-grey-f5f7 ${className}`}
      loading='lazy'
    />
  );
}

export function Rating({ value, count }: { value: number | null; count?: number }) {
  return (
    <span className='flex items-center gap-1 text-sm text-grey-price'>
      <Star size={16} className={value ? "fill-yellow text-yellow" : ""} />
      {value ? value.toFixed(1) : "—"}
      {count !== undefined && <span>({count})</span>}
    </span>
  );
}

export function useAddToCart() {
  const t = useTranslations();
  const router = useRouter();
  const { data: me } = useMeQuery();
  const { data: cart } = useCartQuery(undefined, { skip: me?.user?.role !== "buyer" });
  const [setItem, state] = useSetCartItemMutation();
  // held — сколько уже набрали кликами, accepted — сколько сервер подтвердил.
  // Иначе пачка быстрых нажатий читает одну и ту же корзину и уходит за остаток.
  const held = useRef(new Map<number, number>());
  const accepted = useRef(new Map<number, number>());
  const running = useRef(new Set<number>());

  const flush = (bookId: number, title: string, saved: number) => {
    if (running.current.has(bookId)) return;
    running.current.add(bookId);
    void (async () => {
      let failed = false;
      let increased = false;
      try {
        while (!failed) {
          const next = held.current.get(bookId) ?? 0;
          const done = accepted.current.get(bookId) ?? saved;
          if (next <= done) break;
          try {
            await setItem({ bookId, quantity: next }).unwrap();
            accepted.current.set(bookId, next);
            increased = true;
          } catch (e) {
            const fallback = accepted.current.get(bookId) ?? saved;
            held.current.set(bookId, fallback);
            accepted.current.set(bookId, fallback);
            failed = true;
            const text = errorCode(e) === "OUT_OF_STOCK"
              ? t("cart.outOfStock", { books: errorMessage(e) || title })
              : errorMessage(e);
            addToast({ title: text, color: "danger" });
          }
        }
        if (increased) addToast({ title: t("book.inCart"), color: "success" });
      } finally {
        running.current.delete(bookId);
        const next = held.current.get(bookId) ?? 0;
        const done = accepted.current.get(bookId) ?? saved;
        if (!failed && next > done) flush(bookId, title, done);
      }
    })();
  };

  const add = (bookId: number, stock: number, title: string) => {
    if (me?.user?.role !== "buyer") return router.push("/login");
    if (!cart) return;
    const saved = cart.find((i) => i.book_id === bookId)?.quantity ?? 0;
    const current = Math.max(saved, held.current.get(bookId) ?? 0, accepted.current.get(bookId) ?? 0);
    if (current >= stock) {
      addToast({ title: t("cart.outOfStock", { books: title }), color: "danger" });
      return;
    }
    held.current.set(bookId, current + 1);
    flush(bookId, title, saved);
  };

  const inCart = (bookId: number) => cart?.some((i) => i.book_id === bookId) ?? false;
  return { add, inCart, isLoading: state.isLoading };
}

export function BookCard({ book }: { book: Book }) {
  const t = useTranslations();
  const { format } = useCurrency();
  const { add, inCart } = useAddToCart();
  return (
    <div className='flex flex-col rounded-md bg-grey-f5f7 p-3 shadow-normal'>
      <Link href={`/book/${book.book_id}`} className='flex flex-col gap-2 flex-1'>
        <Cover src={book.cover_url} title={book.title} className='h-[230px] w-full rounded' />
        <p className='font-medium line-clamp-2 min-h-[48px]'>{book.title}</p>
        <p className='text-sm text-grey-price line-clamp-1'>{book.authors}</p>
        <Rating value={book.rating} count={book.reviews_count} />
      </Link>
      <div className='mt-2 flex items-center justify-between gap-2'>
        <span className='text-lg font-semibold'>{format(book.price_byn)}</span>
        {book.stock > 0 ? (
          <Button size='sm' radius='sm' className='bg-orange-main text-white' onPress={() => add(book.book_id, book.stock, book.title)}>
            {inCart(book.book_id) ? t("book.inCart") : t("book.addToCart")}
          </Button>
        ) : (
          <span className='text-sm text-red'>{t("common.outOfStock")}</span>
        )}
      </div>
    </div>
  );
}

export function BookGrid({ books }: { books: Book[] }) {
  return (
    <div className='grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'>
      {books.map((b) => (
        <BookCard key={b.book_id} book={b} />
      ))}
    </div>
  );
}
