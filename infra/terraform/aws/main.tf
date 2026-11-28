# =============================================================================
# ByteVault Media on AWS: one EC2 host running the full Docker Compose stack.
#   Internet --80--> nginx (React SPA + reverse proxy) --> Spring Cloud Gateway
#            --8761-> Eureka dashboard (read-only demo)
#   Postgres, the gateway and all services are on a private Docker network.
# =============================================================================

data "aws_vpc" "default" {
  default = true
}

data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# Secrets are generated here, so none are committed to Git or typed by hand.
resource "random_password" "db" {
  length  = 24
  special = false
}

resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "random_password" "gateway" {
  length  = 40
  special = false
}

resource "aws_security_group" "bytevault" {
  name        = "bytevault-web"
  description = "ByteVault Media: HTTP, Eureka dashboard, optional SSH"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "Web app, API and Swagger through nginx"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "Eureka service registry dashboard"
    from_port   = 8761
    to_port     = 8761
    protocol    = "tcp"
    cidr_blocks = [var.eureka_cidr]
  }

  dynamic "ingress" {
    for_each = var.key_name == "" ? [] : [1]
    content {
      description = "SSH"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = [var.ssh_cidr]
    }
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Allocated before the instance so its address can be baked into the app config.
resource "aws_eip" "bytevault" {
  domain = "vpc"
  tags   = { Name = "bytevault-ip" }
}

resource "aws_instance" "bytevault" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  key_name               = var.key_name == "" ? null : var.key_name
  vpc_security_group_ids = [aws_security_group.bytevault.id]

  root_block_device {
    volume_size = var.root_volume_gb
    volume_type = "gp3"
    encrypted   = true
  }

  metadata_options {
    http_tokens = "required" # IMDSv2 only
  }

  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    repo_url       = var.repo_url
    repo_branch    = var.repo_branch
    public_url     = "http://${aws_eip.bytevault.public_ip}"
    db_password    = random_password.db.result
    jwt_secret     = random_password.jwt.result
    gateway_secret = random_password.gateway.result
  })
  user_data_replace_on_change = true

  tags = { Name = "bytevault-app" }
}

resource "aws_eip_association" "bytevault" {
  instance_id   = aws_instance.bytevault.id
  allocation_id = aws_eip.bytevault.id
}
