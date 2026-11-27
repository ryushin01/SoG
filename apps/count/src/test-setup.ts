import 'fake-indexeddb/auto';

import { setDefaultSeedLoader } from '@sog/wms-server';
import { loadDemoSeed } from '@sog/wms-server/demo-seed';

// 브라우저에서는 데모 서버가 정적 파일 demo-seed.json을 받지만, 테스트(jsdom)는 같은 파일을 묶어서 씁니다.
setDefaultSeedLoader(loadDemoSeed);
