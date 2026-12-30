--
-- PostgreSQL database dump
--

\restrict eZxJhFJghlnzFRmPQXu5IO3ufhYuLegVRrwQOKpWWXxtdi6gPY5r8wLTxK0YLSk

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: drizzle; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA drizzle;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: __drizzle_migrations; Type: TABLE; Schema: drizzle; Owner: -
--

CREATE TABLE drizzle.__drizzle_migrations (
    id integer NOT NULL,
    hash text NOT NULL,
    created_at bigint
);


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE; Schema: drizzle; Owner: -
--

CREATE SEQUENCE drizzle.__drizzle_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: drizzle; Owner: -
--

ALTER SEQUENCE drizzle.__drizzle_migrations_id_seq OWNED BY drizzle.__drizzle_migrations.id;


--
-- Name: admin_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    login text NOT NULL,
    password_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: models; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.models (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sha256 text NOT NULL,
    size_bytes integer NOT NULL,
    preview_sha256 text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    room_color text NOT NULL,
    cutout_sha256 text,
    light_sha256 text,
    light_size_bytes integer,
    report jsonb
);


--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


--
-- Name: showrooms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.showrooms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    model_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    fit jsonb DEFAULT '{"scale": 1, "offset": [0, 0, 0], "rotation": [0, 0, 0]}'::jsonb NOT NULL
);


--
-- Name: __drizzle_migrations id; Type: DEFAULT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations ALTER COLUMN id SET DEFAULT nextval('drizzle.__drizzle_migrations_id_seq'::regclass);


--
-- Data for Name: __drizzle_migrations; Type: TABLE DATA; Schema: drizzle; Owner: -
--

COPY drizzle.__drizzle_migrations (id, hash, created_at) FROM stdin;
1	03986acdae14c0c4db822a9102f3feec37ef29c72c670a71f6856328e78f7ed3	1798470121090
2	d1f2312ed7949a8939d743592dd4dfdfec24c24a92089d7f65485f8984b4c9dc	1798481295115
3	5aa363876f6efa24c4ac7f6dfee1cdc67091d4aad551bdadbb5e68a25464546b	1798485794627
4	a295922aefd58724ba7d0097d16d0c412d7d419e83a899e07c1dfcc27fd20c9a	1798542439534
\.


--
-- Data for Name: admin_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.admin_users (id, login, password_hash, created_at) FROM stdin;
\.


--
-- Data for Name: models; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.models (id, sha256, size_bytes, preview_sha256, created_at, room_color, cutout_sha256, light_sha256, light_size_bytes, report) FROM stdin;
8dd362b7-f5f8-4465-959a-8d637ceeece4	2c65c1daabfa862c3daf39f3addb61fb222111e795f1715e13144f81ef0da7ff	355524	71698ae9ab23420ddc4b15f97a7f76d8b90e6e5e1d7ad976b472602e40586507	2026-12-30 17:40:30.939933+00	#78a48c	547ce085f3e57e3a9ebc3a16baf86b8f50d7ea4453aa3381d6fc2b6b40bf02e6	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 0, "maxSide": 4096, "resized": 0}, "sizeBytes": 355524, "triangles": 55998}
abde8535-dd87-449f-8e32-f6e2fd41cb71	693fc9164b74c8b2d2e76a5e8943a029f7e72557d4c6bfc0b7fb42ccde64109d	352968	8f14d8e219712995b2a7fb3296246c6548c203d30b27eb8b1fee35d19839c148	2026-12-30 17:40:43.967836+00	#ddb050	1c94633753fd4bfaa0124fcef1a776203cc64f66ed1305287d64ff642b87410e	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 0, "maxSide": 4096, "resized": 0}, "sizeBytes": 352968, "triangles": 56000}
f6919ec3-fd97-487e-81ec-667d24ca19e9	7860a29702c321ea1e9ab0fe4e6792668d2ab2ee538a2d20a919b08864881881	450204	9384170725098b2bdf9ba1aebbd6bb38ea59c8aa4b9547cddb44f54cfd32cdd7	2026-12-30 17:41:38.652223+00	#953229	db6f1181fa38c2cb98fedd3d3b12ee0767abd96a8ae67d9bc485178a51a143bd	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 1, "maxSide": 4096, "resized": 0}, "sizeBytes": 450204, "triangles": 56000}
e1d1542b-fd97-4875-9844-460674bf405a	7015dc04159a9b375f008c3dbf9917a585f071ec875aeb057241e1b036662aa7	352696	dc725a06ea74ba202516a31e1b0c051967db03b54d569e0df42d9e7b3861058d	2026-12-30 17:40:54.020812+00	#a23d3a	2499626fa890c942cfdad92a6dc5ab3dd831d4a4514ced76657d0b18ab0a61b7	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 0, "maxSide": 4096, "resized": 0}, "sizeBytes": 352696, "triangles": 56000}
0eebc9c7-7e0f-43b8-982e-8f2ea8b0a7be	233664c438f8bd2ce0213be2774c71c4b1fb825153d3908292fa779c0b04cc86	332472	6d6e9841d2803e3cc0111dd31b71466798cb3bd3fdab9bbc560195efbb6f80c1	2026-12-30 17:41:06.219749+00	#bab7af	cfaaa274e9f43350562cf8516f19756f593a4dc7c4a8d164f515216f2d47cbc7	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 0, "maxSide": 4096, "resized": 0}, "sizeBytes": 332472, "triangles": 56000}
ee64855a-9887-41f6-8a4a-d1d94a194ae2	47bb8488b108940f41ad7edeed0d6fccfbf9dfb610f362b6c70c0996cb2aad59	474632	94218cfcfbeb4c800af2c7ed1bbe6317f095c9c305d3f818fd6bc683da10ca4d	2026-12-30 17:41:17.684554+00	#007178	00e70048c899300145727be21671984a4743db408bb154853b9ea6ff21740fb9	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 1, "maxSide": 4096, "resized": 0}, "sizeBytes": 474632, "triangles": 56000}
900871bb-4246-4ee2-86e2-7cf9070ab72b	8a73df6b92414d6e8fb601a0790b5b200b5e492ee1d4406c33cc18ec01d04417	5936	9a03c32fb6c8c1036a51522da03381e621e1ae65f333a8dacc54e2c60421d796	2026-12-30 17:41:49.946223+00	#e78951	ed1bce89f2bee523bdbc8a26b886e6cc110ff44102839a2d8ece410e61769bd9	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 0, "maxSide": 4096, "resized": 0}, "sizeBytes": 5936, "triangles": 136}
eef192b2-57f7-4343-9a8c-853614af546e	b83c1c91f0cb214cc5e9e0c474e1c15f0d6977b1e7cd5dc466d6dc55c5237514	343304	3bbbb838bc706417f731412af8e0a47185419029351747dff9586bfae3bd929e	2026-12-30 17:41:26.936977+00	#3c688b	5d98ac12d5b004501ab8b79a1cc749189e6f21f22ef97eaf398c35110444a905	\N	\N	{"light": {"status": "not_needed"}, "textures": {"total": 0, "maxSide": 4096, "resized": 0}, "sizeBytes": 343304, "triangles": 56000}
\.


--
-- Data for Name: showrooms; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.showrooms (id, title, model_id, created_at, updated_at, fit) FROM stdin;
3f0c9bfa-7cae-41a1-a081-aa028787d855	Ram	8dd362b7-f5f8-4465-959a-8d637ceeece4	2026-12-30 17:40:39.28073+00	2026-12-30 17:40:39.28073+00	{"scale": 1.09, "offset": [0, -5, -25], "rotation": [0, 0, 0]}
46447f95-2660-41b2-a06b-9f3bd557871a	Night Owl	abde8535-dd87-449f-8e32-f6e2fd41cb71	2026-12-30 17:40:50.037439+00	2026-12-30 17:40:50.037439+00	{"scale": 0.86, "offset": [0, 22, -21], "rotation": [0, 0, 0]}
00240536-d080-4cbd-8f14-3e70bd36048d	Grin	e1d1542b-fd97-4875-9844-460674bf405a	2026-12-30 17:41:01.711218+00	2026-12-30 17:41:01.711218+00	{"scale": 1, "offset": [0, -3, -9], "rotation": [0, 0, 0]}
89c39eef-ed1e-4a12-9245-4eefc93c05c1	Hollow	0eebc9c7-7e0f-43b8-982e-8f2ea8b0a7be	2026-12-30 17:41:12.808534+00	2026-12-30 17:41:12.808534+00	{"scale": 0.99, "offset": [0, 9, 2], "rotation": [0, 0, 0]}
8916508a-5c09-4c00-a3ba-f6e169590cca	Street Cat	ee64855a-9887-41f6-8a4a-d1d94a194ae2	2026-12-30 17:41:22.714709+00	2026-12-30 17:41:22.714709+00	{"scale": 1.01, "offset": [0, 26, -51], "rotation": [0, 0, 0]}
4e88373a-2c67-4372-b66b-c6ddd29e358c	Long Beak	eef192b2-57f7-4343-9a8c-853614af546e	2026-12-30 17:41:33.569232+00	2026-12-30 17:41:33.569232+00	{"scale": 0.89, "offset": [0, 2, -6], "rotation": [0, 0, 0]}
27089b92-55c8-487a-9f0f-93fdad367768	Black Oni	f6919ec3-fd97-487e-81ec-667d24ca19e9	2026-12-30 17:41:45.049196+00	2026-12-30 17:41:45.049196+00	{"scale": 1.21, "offset": [0, 39, -9], "rotation": [0, 0, 0]}
fd9c9051-8a04-4407-a329-863c13460441	Paper Fox	900871bb-4246-4ee2-86e2-7cf9070ab72b	2026-12-30 17:41:54.00585+00	2026-12-30 17:41:54.00585+00	{"scale": 0.99, "offset": [0, 31, -35], "rotation": [0, 0, 0]}
\.


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE SET; Schema: drizzle; Owner: -
--

SELECT pg_catalog.setval('drizzle.__drizzle_migrations_id_seq', 4, true);


--
-- Name: __drizzle_migrations __drizzle_migrations_pkey; Type: CONSTRAINT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations
    ADD CONSTRAINT __drizzle_migrations_pkey PRIMARY KEY (id);


--
-- Name: admin_users admin_users_login_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_login_unique UNIQUE (login);


--
-- Name: admin_users admin_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (id);


--
-- Name: models models_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.models
    ADD CONSTRAINT models_pkey PRIMARY KEY (id);


--
-- Name: models models_sha256_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.models
    ADD CONSTRAINT models_sha256_unique UNIQUE (sha256);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (sid);


--
-- Name: showrooms showrooms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.showrooms
    ADD CONSTRAINT showrooms_pkey PRIMARY KEY (id);


--
-- Name: IDX_session_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_session_expire" ON public.session USING btree (expire);


--
-- Name: showrooms_model_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX showrooms_model_id_idx ON public.showrooms USING btree (model_id);


--
-- Name: showrooms showrooms_model_id_models_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.showrooms
    ADD CONSTRAINT showrooms_model_id_models_id_fk FOREIGN KEY (model_id) REFERENCES public.models(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict eZxJhFJghlnzFRmPQXu5IO3ufhYuLegVRrwQOKpWWXxtdi6gPY5r8wLTxK0YLSk

