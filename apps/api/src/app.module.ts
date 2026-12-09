import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PeopleModule } from './people/people.module.js';
import { SearchModule } from './search/search.module.js';
import { SitesModule } from './sites/sites.module.js';
import { VisitsModule } from './visits/visits.module.js';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: () => ({
        uri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/smallweb',
        // Model providers resolve only after their indexes are built.
        waitForModelInit: true,
      }),
    }),
    SitesModule,
    PeopleModule,
    VisitsModule,
    SearchModule,
  ],
})
export class AppModule {}
