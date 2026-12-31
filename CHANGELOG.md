# Changelog

## 0.1.0 (2026-12-31)


### Features

* **001:** add style checks, repository templates and the README (user stories 4 and 5) ([b90eead](https://github.com/daonamthuan/stage-pass/commit/b90eead0d0dc30d8fb2ea483befc6e677cbf91c6))
* **001:** add the CI quality gates (user story 3) ([768e597](https://github.com/daonamthuan/stage-pass/commit/768e597af865a123d33faaf7e1bff4548897532e))
* **001:** run the system locally with health checks (user story 2) ([fd51a42](https://github.com/daonamthuan/stage-pass/commit/fd51a422998bd5aec5ffa5f0970176839e0da49e))
* **api:** answer every error in one format (AC-06.1 to AC-06.7) ([86126bd](https://github.com/daonamthuan/stage-pass/commit/86126bd2d873293d1a9b6151eacd068e745b31b5))
* **api:** browse upcoming events (AC-23.1 to AC-23.6) ([7e8d829](https://github.com/daonamthuan/stage-pass/commit/7e8d829cf4c2a0e1e698abedc9d6f5352db5ee82))
* **api:** create an event as a draft (AC-25.1 to AC-25.6) ([7edf550](https://github.com/daonamthuan/stage-pass/commit/7edf55025acea44ca37ee5f482bebb88f1720a7f))
* **api:** create the first admin from configuration (AC-11.1 to AC-11.7) ([809666f](https://github.com/daonamthuan/stage-pass/commit/809666fa0767d82eb0bb8a003ceb0e175c75484e))
* **api:** hold a seat (AC-26.1 to AC-26.6) ([0f87ac7](https://github.com/daonamthuan/stage-pass/commit/0f87ac7a8bb25c4cf35673b075c9a63129ed53e9))
* **api:** hold several seats at once (AC-28.1 to AC-28.6) ([0b07bf9](https://github.com/daonamthuan/stage-pass/commit/0b07bf9af7c4cbd947b74fe2f481c5bc5cbe8778))
* **api:** let an admin change a role (AC-10.1 to AC-10.7) ([d850df7](https://github.com/daonamthuan/stage-pass/commit/d850df7a0de57ab90d53e1e9707a9440ce63a134))
* **api:** log in (AC-08.1 to AC-08.7) ([a54fa3b](https://github.com/daonamthuan/stage-pass/commit/a54fa3bd984bca6f656cce660364279749f774c2))
* **api:** log out (AC-41.1 to AC-41.6) ([c31c2a7](https://github.com/daonamthuan/stage-pass/commit/c31c2a71dc90fae76c78a0b486fca534b92e06c5))
* **api:** log out on all devices at once (AC-20.1 to AC-20.6) ([6297046](https://github.com/daonamthuan/stage-pass/commit/629704619069baa159e8acead8132b2bb561eaa1))
* **api:** publish an event (AC-27.1 to AC-27.5) ([7a17cde](https://github.com/daonamthuan/stage-pass/commit/7a17cde33fb1951344aa0f75498ccd1287c50765))
* **api:** record who created and changed every row (AC-42.1 to AC-42.7) ([c71ca2b](https://github.com/daonamthuan/stage-pass/commit/c71ca2bca171c98dc2db172f42907eaef98f8d79))
* **api:** register an account (AC-07.1 to AC-07.7) ([adfe2ee](https://github.com/daonamthuan/stage-pass/commit/adfe2eed1eee653052a22a654481ce95e0c6b6d9))
* **api:** see the seat map of an event (AC-24.1 to AC-24.6) ([b4b87d8](https://github.com/daonamthuan/stage-pass/commit/b4b87d8eed30b5685fa29d3a31bebd828ab6bf3a))
* **api:** see your own account (AC-09.1 to AC-09.7) ([2c81e79](https://github.com/daonamthuan/stage-pass/commit/2c81e791174ff847f8815d595cb022cd7b91e4a5))
* **api:** stay logged in with a refresh token (AC-12.1 to AC-12.7) ([d836720](https://github.com/daonamthuan/stage-pass/commit/d836720f96fac3ddd39c186cd0cc76634dc0b4d0))


### Bug Fixes

* **036:** use UTC on every database connection (AC-08.1) ([39ff123](https://github.com/daonamthuan/stage-pass/commit/39ff1234fb6b68222c176f3849e25cae1ee77910))
* **api:** let Postgres end a stalled transaction (AC-07.1) ([cffb782](https://github.com/daonamthuan/stage-pass/commit/cffb782cae7c69650ea752e5acc63a820e33d68f))


### Code Refactoring

* **040:** name the errors after their HTTP status ([b2610cb](https://github.com/daonamthuan/stage-pass/commit/b2610cb70cdc57d94ba859e8e396f13209fcef6f))


### Tests

* **repo:** add workspace checks for user story 1 (AC-01.1 to AC-01.4) ([725f37c](https://github.com/daonamthuan/stage-pass/commit/725f37c4a5c51d98fec97987590bf7471a129eaa))


### Documentation

* **001:** add monorepo foundation spec, plan and tasks ([#4](https://github.com/daonamthuan/stage-pass/issues/4)) ([5be7452](https://github.com/daonamthuan/stage-pass/commit/5be745213330496d814c02e4b3f90a3e3325c8ed))
* **002:** add user authentication spec, plan and tasks ([1eadbfc](https://github.com/daonamthuan/stage-pass/commit/1eadbfcce3b0b3a41bc34b47d56077a98185aeaa))
* **004:** plan the web app first and give every task its own spec ([#19](https://github.com/daonamthuan/stage-pass/issues/19)) ([2e7daf6](https://github.com/daonamthuan/stage-pass/commit/2e7daf605e87ed796fc17eb8ea10100113d7a940))
* **006:** specify one format for every error ([ee401bd](https://github.com/daonamthuan/stage-pass/commit/ee401bd2441bf121c0feae6ef3ea3a73aa04b235))
* **007:** specify how to register an account ([ebf6752](https://github.com/daonamthuan/stage-pass/commit/ebf6752f8000799e6f26f80fb214c52467c7fce4))
* **008:** specify how to log in ([ab7f5c7](https://github.com/daonamthuan/stage-pass/commit/ab7f5c7ab8df135858732488a7e2e7181e52dcfb))
* **009:** specify how to see your own account ([706fb92](https://github.com/daonamthuan/stage-pass/commit/706fb92ec3ef80ea7b69714c66b22a1a7f570c69))
* **010:** specify how an admin changes a role ([3d03dfd](https://github.com/daonamthuan/stage-pass/commit/3d03dfd9075afadbb49cdc946eca88fe1049fa4f))
* **011:** specify how to create the first admin ([1b04f48](https://github.com/daonamthuan/stage-pass/commit/1b04f4840639c6cf877ff09d38e54bec5a6e2cb1))
* **012:** specify how a user stays logged in ([5889e4f](https://github.com/daonamthuan/stage-pass/commit/5889e4fec15b4148395584babb1eb99ca88e456c))
* **014:** design Phase 1, booking on a monolith ([36e3973](https://github.com/daonamthuan/stage-pass/commit/36e397367a3a8b30ca234c48f330f97075dcc8fc))
* **016:** let the owner approve a spec in the chat ([b55b146](https://github.com/daonamthuan/stage-pass/commit/b55b14603afb8c9097b6521e7cc01bfaeb8d12b4))
* **018:** merge pull requests with a rebase ([693ba62](https://github.com/daonamthuan/stage-pass/commit/693ba62d68411a2f7f995c3555c6d6b927d53eeb))
* **020:** specify how a user logs out on all devices ([2b5f637](https://github.com/daonamthuan/stage-pass/commit/2b5f6370d72f51166bdefb085196e894584583e9))
* **022:** say what happens when someone finds a bug ([90c21c1](https://github.com/daonamthuan/stage-pass/commit/90c21c19509c2a4114d5e2724802c69993d46db9))
* **023:** specify how to browse upcoming events ([60f6253](https://github.com/daonamthuan/stage-pass/commit/60f6253da5763136ef5addc34b7819cc5168f846))
* **024:** specify how to see the seat map of an event ([74e13ac](https://github.com/daonamthuan/stage-pass/commit/74e13ac7ede350b159e280e8722efa62bf03316e))
* **025:** specify how to create an event as a draft ([24b7a85](https://github.com/daonamthuan/stage-pass/commit/24b7a85bf56c28cffb0b550d507f748a70d449e3))
* **026:** specify how to hold a seat ([9781fa5](https://github.com/daonamthuan/stage-pass/commit/9781fa5f7b13fe56bcb300b683c791b5410b68d0))
* **027:** specify how to publish an event ([bfbd14e](https://github.com/daonamthuan/stage-pass/commit/bfbd14e1b5dac7b3b3bf5d5cdfd83cacb8664e00))
* **028:** specify how to hold several seats at once ([72a083c](https://github.com/daonamthuan/stage-pass/commit/72a083ceb5dabb9f0f43e301629f42b6a012482d))
* **038:** tick every box and delete the branch on merge ([5686b82](https://github.com/daonamthuan/stage-pass/commit/5686b82e3d06a5fdc6a2e98b5ae4713a154efdbe))
* **041:** specify how a user logs out ([da21474](https://github.com/daonamthuan/stage-pass/commit/da21474783e0dbee619b7b6a41de84f333d8c527))
* **042:** specify how every row says who created and changed it ([855fd74](https://github.com/daonamthuan/stage-pass/commit/855fd747b5a9a1045364a7d9b8e1ae079d8df83d))
* add architecture rule to CLAUDE.md conventions ([c4abf8a](https://github.com/daonamthuan/stage-pass/commit/c4abf8a7d9bed6e886c40fa6ba5810a67cd4ab51))
* add coding standards and phase the tech stack ([#2](https://github.com/daonamthuan/stage-pass/issues/2)) ([0083c57](https://github.com/daonamthuan/stage-pass/commit/0083c57696fc32341fc019e4a89f0d0dbc51437d))
* align tasks template and force-push guidance with ADR 0003 ([#11](https://github.com/daonamthuan/stage-pass/issues/11)) ([87879f6](https://github.com/daonamthuan/stage-pass/commit/87879f6d8c293e9a757b16977f95454f1ca6a595))
* amend constitution to v1.0.1 (one commit per part of the work) ([#10](https://github.com/daonamthuan/stage-pass/issues/10)) ([fed557c](https://github.com/daonamthuan/stage-pass/commit/fed557c95b3dd3cd6004aa95e5f4a590783d61d2))
* define three test types and switch to Jest ([#3](https://github.com/daonamthuan/stage-pass/issues/3)) ([ea9081b](https://github.com/daonamthuan/stage-pass/commit/ea9081b303e677b425b3c103e1b1989fad1dd5f6))
* deliver work in small numbered tasks, reviewed at two gates ([#18](https://github.com/daonamthuan/stage-pass/issues/18)) ([05d41b4](https://github.com/daonamthuan/stage-pass/commit/05d41b4e823cde62b52ec493c33e739a975548d5))


### Continuous Integration

* configure CodeRabbit reviews ([e5e628a](https://github.com/daonamthuan/stage-pass/commit/e5e628a151d23ccabad94e1c133abdae35b4bd32))
* set up release-please for changelog and phase releases ([#5](https://github.com/daonamthuan/stage-pass/issues/5)) ([e1728a1](https://github.com/daonamthuan/stage-pass/commit/e1728a1e83ffcf4f1f7a02bc685bb23e8d8a72a3))
* start releases at 0.1.0 ([#7](https://github.com/daonamthuan/stage-pass/issues/7)) ([66e09b9](https://github.com/daonamthuan/stage-pass/commit/66e09b9b44b9bc42b2af69e5b1d9d062689ae1c7))


### Miscellaneous Chores

* **001:** set up the monorepo tooling and package skeletons (T001-T015) ([bc30fb8](https://github.com/daonamthuan/stage-pass/commit/bc30fb88e46d001b440a17c6a0f836d10d3946ea))
* **005:** clean up comments and check the local database over TCP ([#20](https://github.com/daonamthuan/stage-pass/issues/20)) ([e39cfd4](https://github.com/daonamthuan/stage-pass/commit/e39cfd4a2e7bdc2634d95f9bdea2de3e8be53f75))
* **017:** show which test broke in the repository checks ([cc5e67b](https://github.com/daonamthuan/stage-pass/commit/cc5e67ba8f14c8feb45a0a2e00860cade825a6ea))
* **037:** stop a login test from failing by chance (AC-08.5) ([3f74fd4](https://github.com/daonamthuan/stage-pass/commit/3f74fd4ebb33b8e7ea44402e9b8479bd8e0b18d5))
* **039:** comment only what is complex or easy to misread ([a527f0a](https://github.com/daonamthuan/stage-pass/commit/a527f0adc8cc9ad0829428ebaa9e48d3dcb9ceca))
* **044:** apply the comment rule to the repository checks ([09f8570](https://github.com/daonamthuan/stage-pass/commit/09f857074c2be8638f6a3780bf4848c35fbe8560))
* **045:** name injected dependencies after their class ([194f2e8](https://github.com/daonamthuan/stage-pass/commit/194f2e8c74575eabd9b18d3ee6e9f762d48a1c6c))
* initial commit with constitution and SDD tooling ([792c8a1](https://github.com/daonamthuan/stage-pass/commit/792c8a169672977540b90e681284bbb48b963eea))
* **review:** add staff-reviewer agent ([21508d2](https://github.com/daonamthuan/stage-pass/commit/21508d2d92d2f0018f8910f19dd9a2e5471314e4))
* **review:** track finding resolutions in review reports ([13eb460](https://github.com/daonamthuan/stage-pass/commit/13eb4604c17c1234a1af80539f39da96a3a950c5))
* switch SDD workflow to GitHub Spec Kit ([#1](https://github.com/daonamthuan/stage-pass/issues/1)) ([7696b63](https://github.com/daonamthuan/stage-pass/commit/7696b634a1ac8a27903f2229bf69b414ff365f14))
