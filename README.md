# Backend API

Insighta Labs+ Backend API - Node.js/Express REST API with PostgreSQL database, OAuth authentication, and comprehensive profile management capabilities.

## Backend Overview

The backend serves as the core API layer for the Insighta Labs+ platform, providing secure authentication, profile management, search capabilities, and data export functionality. Built with enterprise-grade patterns including OAuth + PKCE, RBAC, rate limiting, and structured logging.

## API Features

### Authentication & Authorization
- OAuth 2.0 + PKCE authentication flow
- Role-based access control (Admin/Analyst)
- Automatic token refresh and rotation
- CSRF protection for web requests
- Session management with secure cookies

### Profile Management
- CRUD operations for profiles
- Advanced filtering and sorting
- Natural language search
- CSV export with filtering
- Pagination support

### Security & Performance
- Rate limiting with user-specific quotas
- Input validation and sanitization
- SQL injection prevention
- Request/response logging
- Error handling and monitoring

## Authentication

### OAuth + PKCE Flow
The backend implements OAuth 2.0 with PKCE (Proof Key for Code Exchange) for secure authentication:

1. **Authorization Request**: Client generates code verifier and challenge
2. **User Authorization**: Redirect to GitHub OAuth with PKCE parameters
3. **Code Exchange**: Exchange authorization code for tokens
4. **Token Validation**: Verify tokens with PKCE challenge
5. **Session Creation**: Create secure session with HTTP-only cookies

### Token Lifecycle
- **Access Tokens**: Short-lived (15 minutes) for API access
- **Refresh Tokens**: Long-lived (7 days) for session renewal
- **Automatic Rotation**: Refresh tokens rotate on each use
- **Secure Storage**: HTTP-only cookies for web, local file for CLI

### Session Management
```javascript
// Session middleware creates secure cookies
res.cookie('access_token', accessToken, {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: 15 * 60 * 1000 // 15 minutes
});
```

## RBAC (Role-Based Access Control)

### Role Definitions
- **Admin**: Full access to all features including profile creation/deletion
- **Analyst**: Read-only access with search and export capabilities

### Permission Matrix
| Endpoint | Admin | Analyst |
|----------|-------|---------|
| GET /api/profiles | ✅ | ✅ |
| POST /api/profiles | ✅ | ❌ |
| GET /api/profiles/:id | ✅ | ✅ |
| PUT /api/profiles/:id | ✅ | ❌ |
| DELETE /api/profiles/:id | ✅ | ❌ |
| GET /api/profiles/search | ✅ | ✅ |
| GET /api/profiles/export | ✅ | ✅ |

### Implementation
```javascript
// Middleware for role-based access
function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({ message: 'Permission denied' });
    }
    next();
  };
}
```

## API Versioning

### Version Strategy
- URL-based versioning: `/api/v1/`
- Header-based versioning: `X-API-Version: v1`
- Backward compatibility maintained within major versions
- Deprecation warnings for outdated versions

### Version Headers
```javascript
// Request headers
X-API-Version: v1
Content-Type: application/json

// Response headers
X-API-Version: v1
X-Rate-Limit-Remaining: 95
X-Rate-Limit-Reset: 1640995200
```

## Rate Limiting

### Configuration
- **Window**: 15 minutes (900,000ms)
- **Requests**: 100 per window per user
- **Strategy**: Sliding window with user identification
- **Storage**: In-memory with Redis fallback

### Implementation
```javascript
// Rate limiting middleware
const rateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  keyGenerator: (req) => req.user?.id || req.ip,
  handler: (req, res) => {
    res.status(429).json({
      message: 'Rate limit exceeded',
      retryAfter: Math.ceil(windowMs / 1000)
    });
  }
});
```

### Response Headers
```
X-Rate-Limit-Limit: 100
X-Rate-Limit-Remaining: 95
X-Rate-Limit-Reset: 1640995200
Retry-After: 300
```

## Logging

### Structured Logging
```javascript
// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    logger.info('API Request', {
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration: Date.now() - start,
      userId: req.user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });
  });
  
  next();
});
```

### Log Levels
- **ERROR**: System errors, authentication failures
- **WARN**: Rate limiting, deprecated endpoints
- **INFO**: Successful requests, user actions
- **DEBUG**: Detailed debugging information

### Security Events
```javascript
// Security event logging
logger.warn('Security Event', {
  event: 'failed_authentication',
  ip: req.ip,
  userAgent: req.get('User-Agent'),
  timestamp: new Date().toISOString()
});
```

## CSV Export

### Export Endpoint
```javascript
// GET /api/v1/profiles/export?format=csv&gender=female&country=US
app.get('/api/v1/profiles/export', authenticate, async (req, res) => {
  try {
    const filters = buildFilters(req.query);
    const profiles = await Profile.findAll(filters);
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=profiles.csv');
    
    const csv = convertToCSV(profiles);
    res.send(csv);
  } catch (error) {
    res.status(500).json({ message: 'Export failed' });
  }
});
```

### CSV Format
```csv
id,name,age,gender,country_name,created_at
123,John Doe,25,male,United States,2024-01-01T12:00:00Z
124,Jane Smith,30,female,Canada,2024-01-02T14:30:00Z
```

## Running Locally

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Redis (optional, for rate limiting)

### Setup
```bash
# Clone repository
git clone <repository-url>
cd backend

# Install dependencies
npm install

# Environment setup
cp .env.example .env
# Edit .env with your configuration

# Database setup
npm run migrate
npm run seed  # Optional: seed with sample data

# Start development server
npm run dev
```

### Environment Variables
```env
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/insighta
DB_HOST=localhost
DB_PORT=5432
DB_NAME=insighta
DB_USER=user
DB_PASSWORD=password

# OAuth Configuration
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
OAUTH_REDIRECT_URI=http://localhost:3000/auth/callback

# JWT Configuration
JWT_SECRET=your_jwt_secret_key
JWT_EXPIRES_IN=15m
REFRESH_TOKEN_SECRET=your_refresh_token_secret
REFRESH_TOKEN_EXPIRES_IN=7d

# Session Configuration
SESSION_SECRET=your_session_secret
SESSION_SECURE=false
SESSION_MAX_AGE=7d

# API Configuration
API_BASE_URL=http://localhost:3000
API_VERSION=v1
CORS_ORIGIN=http://localhost:5173

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# Logging
LOG_LEVEL=info
LOG_FORMAT=json
```

## Database Schema

### Users Table
```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  github_id INTEGER UNIQUE NOT NULL,
  username VARCHAR(255) NOT NULL,
  role VARCHAR(50) DEFAULT 'analyst',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Profiles Table
```sql
CREATE TABLE profiles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  age INTEGER,
  gender VARCHAR(50),
  country_name VARCHAR(255),
  gender_probability DECIMAL(3,2),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Sessions Table
```sql
CREATE TABLE sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  refresh_token VARCHAR(255) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## API Endpoints

### Authentication
- `POST /auth/oauth/authorize` - Initiate OAuth flow
- `GET /auth/oauth/callback` - OAuth callback handler
- `POST /auth/refresh` - Refresh access token
- `POST /auth/logout` - Logout user

### Users
- `GET /api/v1/auth/me` - Get current user info
- `GET /api/v1/users` - List users (admin only)

### Profiles
- `GET /api/v1/profiles` - List profiles with filtering
- `POST /api/v1/profiles` - Create profile (admin only)
- `GET /api/v1/profiles/:id` - Get profile by ID
- `PUT /api/v1/profiles/:id` - Update profile (admin only)
- `DELETE /api/v1/profiles/:id` - Delete profile (admin only)
- `GET /api/v1/profiles/search` - Natural language search
- `GET /api/v1/profiles/export` - Export profiles to CSV

### Health & Monitoring
- `GET /health` - Health check endpoint
- `GET /metrics` - Application metrics

## Testing

### Test Structure
```
test/
├── unit/           # Unit tests for individual functions
├── integration/    # Integration tests for API endpoints
├── fixtures/       # Test data and fixtures
└── helpers/        # Test utilities and helpers
```

### Running Tests
```bash
# Run all tests
npm test

# Run specific test suites
npm run test:unit
npm run test:integration
npm run test:e2e

# Run with coverage
npm run test:coverage

# Run in watch mode
npm run test:watch
```

### Example Test
```javascript
// Integration test example
describe('POST /api/v1/profiles', () => {
  it('should create a new profile', async () => {
    const response = await request(app)
      .post('/api/v1/profiles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Test User' });
    
    expect(response.status).toBe(201);
    expect(response.body.data.name).toBe('Test User');
  });
});
```

## Deployment

### Railway Deployment
```bash
# Deploy to Railway
railway login
railway link
railway up

# Set environment variables in Railway dashboard
railway variables set DATABASE_URL=...
railway variables set GITHUB_CLIENT_ID=...
railway variables set GITHUB_CLIENT_SECRET=...
```

### Docker Deployment
```dockerfile
# Dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

```bash
# Build and run
docker build -t insighta-backend .
docker run -p 3000:3000 insighta-backend
```

### Environment-Specific Configurations
- **Development**: Local database, verbose logging, hot reload
- **Staging**: Staging database, structured logging, basic monitoring
- **Production**: Production database, minimal logging, full monitoring

## Performance Optimization

### Database Optimization
- **Indexes**: Strategic indexes on frequently queried columns
- **Queries**: Optimized SQL with proper joins and limits
- **Connections**: Connection pooling for database efficiency

### Caching Strategy
- **Response Caching**: Cache frequently accessed profile data
- **Session Caching**: Cache user sessions in Redis
- **API Caching**: Cache search results and aggregations

### Monitoring
- **Response Time**: Track API response times
- **Error Rates**: Monitor error rates and types
- **Resource Usage**: Track CPU, memory, and database usage

## Security Best Practices

### Input Validation
```javascript
// Example input validation
const profileSchema = Joi.object({
  name: Joi.string().min(1).max(255).required(),
  age: Joi.number().integer().min(0).max(120).optional(),
  gender: Joi.string().valid('male', 'female').optional(),
  country_name: Joi.string().max(255).optional()
});
```

### SQL Injection Prevention
- Use parameterized queries
- Validate all user input
- Escape special characters
- Use ORM for database operations

### Security Headers
```javascript
// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"]
    }
  }
}));
```

## Troubleshooting

### Common Issues
1. **Database Connection**: Check DATABASE_URL and credentials
2. **OAuth Fails**: Verify GitHub OAuth app settings
3. **Rate Limiting**: Check Redis connection and configuration
4. **CORS Issues**: Verify CORS_ORIGIN configuration

### Debug Mode
```bash
# Enable debug logging
DEBUG=insighta:* npm run dev

# Database queries
DEBUG=insighta:db:* npm run dev

# Authentication flow
DEBUG=insighta:auth:* npm run dev
```

### Health Checks
```bash
# Check API health
curl http://localhost:3000/health

# Check database connection
curl http://localhost:3000/health/db

# Check authentication
curl http://localhost:3000/api/v1/auth/me
```

## Contributing

### Development Workflow
1. Create feature branch from main
2. Write tests for new functionality
3. Implement changes with proper error handling
4. Ensure all tests pass
5. Update documentation
6. Submit pull request

### Code Standards
- Use ESLint and Prettier for code formatting
- Write comprehensive tests for all new features
- Follow semantic versioning for API changes
- Document all public endpoints and interfaces
