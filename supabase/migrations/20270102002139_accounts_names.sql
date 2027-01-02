-- The owner, 2 Jan 2027: the built-in accounts of both institutions take the new words. An account keeps its old
-- name where the institution already has one with the new name (book_account_names, 20270101175722).
SELECT public.book_account_names(id) FROM public.institution;
