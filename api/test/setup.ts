import { applyD1Migrations, env } from 'cloudflare:test';
import { clearSmallTalkCache } from '../src/chat/pipeline';
import { clearConfigCache } from '../src/config';
import { clearBookCache } from '../src/db/books';
import { clearMemoryCache } from '../src/db/memory';
import { clearSearchCache } from '../src/db/search';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
clearConfigCache();
clearBookCache();
clearSearchCache();
clearSmallTalkCache();
clearMemoryCache();
